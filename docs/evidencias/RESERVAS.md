# Reservas multilínea y cancelación

Entorno: Windows x64, Node 24.13.0, npm 11.6.2 y PostgreSQL real 18.7. Fecha 2026-12-07, Europe/Madrid. Bases propias p12_dev y p12_test; datos ficticios. [Recibo sanitizado](entrega-2.json).

| Comando o ejecución | Base | Esperado | Observado / conclusión |
| --- | --- | --- | --- |
| Ejecutor de migración incremental con comparación antes/después | p12_dev, p12_test | Esquema nuevo sin modificar tablas anteriores | Una migración por base; contenidos y recuentos anteriores idénticos |
| npm run db:migrate; npm run db:test:prepare | Bases explícitas de inventario | Reaplicación sin alterar historia | Comandos disponibles para reproducir; migración ya aplicada |
| npm run verify | No usa persistencia para reglas | Tipos, lint, reglas, build y revisión correctos | 16 unitarias y builds correctos |
| npm run test:integration | p12_test | Regresión y reservas con persistencia y concurrencia | 33 escenarios correctos, sin mocks de PostgreSQL |
| npm run demo:reservations | p12_dev | Dos productos nuevos con entradas trazables | Stock 10 y 8; sin reset ni reutilización de otro proyecto |
| Playwright conectado: reservationWebFlow | p12_dev | Reserva multilínea, cancelación y consulta con Operaciones | 10/3/7 y 8/2/6; cancelación → 10/0/10 y 8/0/8; controles de solo lectura |
| npm run db:reconcile | p12_dev | F y R coinciden con sus fuentes | Siete productos conciliados, incluida reserva activa adicional |
| npm audit | No aplica | Dependencias sin avisos conocidos | Cero vulnerabilidades en la ejecución registrada |

La migración aplicada es apps/api/migrations/1796648400000_reservations.sql. La inicial 1796634000000_inventory.sql se conserva. El contraste incremental privado está en .local/evidence/delivery-2/incremental-migration.json: antes/después de usuarios, sesiones, productos, stock, movimientos, operaciones y auditoría. Los datos se ordenaron por su clave y se comparó SHA-256 del JSON completo de cada tabla sin publicar sus filas.

## Solapamiento y resultados

Una conexión de control mantiene SELECT FOR UPDATE sobre existencias del candidato. Las peticiones HTTP llegan por conexiones distintas del pool. Un segundo pool con el mismo rol mínimo consulta pg_stat_activity y pg_blocking_pids hasta observar al menos dos procesos esperando bloqueos; entonces se libera la conexión de control. finally revierte el bloqueo y espera todas las solicitudes aunque falle una aserción.

Veinte creaciones con claves distintas, dos unidades por reserva sobre físico diez: cinco 201 y quince 409 con INSUFFICIENT_STOCK, cinco reservas ACTIVAS y 10/10/0. El libro conserva solo la entrada inicial. No se clasifican 500 o 503 como conflictos de disponibilidad.

La carrera reserva 7/salida 7 sobre diez acepta exactamente una: 10/7/3 o 3/0/3. Las solicitudes con cuerpos de orden inverso esperan usando el mismo ORDER BY product_id FOR UPDATE. El recibo conserva recuentos y resultados; el grafo detallado de procesos está en .local/evidence/delivery-2/reservations.json.

Misma clave simultánea: una espera en el INSERT de operaciones y otra en stock, un solo ID de reserva y una retención. Cancelaciones con igual y distinta clave generan una única liberación y evento. Se comprueba reordenación de líneas, UUID en mayúsculas, cambios de cuerpo, aislamiento por actor, conflicto entre movimientos/reservas/cancelaciones y reproducción después de reiniciar la API de pruebas.

## Atomicidad, autorización y conciliación

Triggers exclusivos de p12_test provocan fallos antes de insertar eventos, después de actualizar retenciones y cabecera/líneas. Se verifica rollback de todos los efectos y de la clave; tras retirar el trigger en finally, el mismo intento tiene un único efecto. No hay endpoints de inyección de fallos.

Se prueban cantidades inválidas, 50 líneas válidas, máximo de un millón de unidades, productos inactivos, duplicados por distinto caso UUID y falta de disponibilidad. Los rechazos no dejan retenciones ni reservas parciales.

API directa acredita 401/403, propiedad, Administración sobre reservas ajenas, rol/activación vigentes antes de replay, CSRF y origen. UPDATE/DELETE de líneas y eventos y cambios de creador/borrado de cabecera reciben 42501 con el rol de ejecución. Las restricciones de cantidad/estado se ejercitan en PostgreSQL. Un 23505 de reserva se presenta como RESOURCE_CONFLICT, sin mensaje de SKU.

sql/reconcile.sql preagrega movimientos y reservas ACTIVAS por separado, con REPEATABLE READ READ ONLY. La integración combina múltiples movimientos, reservas activas/canceladas y multilínea y obtiene F14/R5/D9 sin multiplicación por JOIN. Una discrepancia inducida se detecta y hace fallar assertReconciled, utilizado por el ejecutor; se restaura en finally. No se corrigen saldos automáticamente.

## Recorrido React

scripts/prepare-reservation-web.ts crea dos productos ficticios por API, con entradas 10/8; su sesión de preparación se cierra. scripts/browser-reservations.mjs conserva el recorrido reutilizable. Se ejecutó reservationWebFlow con el Playwright conectado y la pestaña de proyectos autorizada.

Comercial creó una reserva de 3/2: 10/3/7 y 8/2/6. Consultó líneas e historia y canceló con motivo, quedando 10/0/10 y 8/0/8. Se observaron una creación y una cancelación. Después creó una reserva adicional de una unidad del primer producto, con 10/1/9, para que Operaciones comprobara solo lectura sobre una reserva ACTIVA.

Referencias finales: cancelada 606c80da, activa ca798531. El contraste SQL independiente verificó una entrada física por producto y ningún movimiento físico añadido al reservar o cancelar. Se conserva .local/evidence/delivery-2/browser.json y web-sql.json.

Método real: fill/selectOption y dispatchEvent para formularios y navegación. El puente Extension-Bridge no ofrece una interacción nativa estable en segundo plano. No se acredita íntegramente puntero ni teclado nativos. No se ejecutó el adaptador CDP opcional ni un despliegue TLS; los rechazos HTTP y las cookies se cubren por integración.

Hallazgo corregido: el nombre accesible de un textarea controlado variaba al conservar texto en el puente. Se añadió aria-label coherente con la etiqueta visible a ambos motivos y se repitió el recorrido completo. El primer ensayo cancelado y sus productos se conservan.

## Criterio de hashes y revisión

Cada hash nuevo identifica su archivo y usa SHA-256 de los bytes locales exactos, sin convertir saltos de línea, salvo el campo explícito lfNormalizedSha256 del lockfile, que sustituye únicamente CRLF por LF antes de UTF-8. El hash del blob Git usa sus bytes exactos.

El hash publicado del lockfile de inventario inicial corresponde a CRLF. Su contenido Git normalizado utiliza LF. Se conserva el recibo histórico y no se presenta la diferencia de representación como cambio de dependencias.

Se revisaron archivos afectados y reglas propias, documentación, comentarios, interfaz, scripts y metadatos. Las licencias e identificadores funcionales legítimos se conservan. No se modifican historial ni materiales remotos. Las evidencias de inventario inicial permanecen históricas, con sus resultados originales.

Esta guía conserva resultados históricos. Su recibo JSON original mantiene bytes, nombres internos y referencias al commit de validación; las rutas anteriores se pueden consultar en ese commit. Las verificaciones posteriores se registran en [estado](../STATUS.md).
