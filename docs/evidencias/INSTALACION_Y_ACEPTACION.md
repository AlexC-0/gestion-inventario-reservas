# Instalación y aceptación de la V1

Entorno validado: Windows x64, Node 24.13.0, npm 11.6.2 y PostgreSQL 18.7 real. Referencia de partida f6aeffe1bca503ac47a545eea0ff1bd7019111f1. Los cambios registrados en ese ensayo eran posteriores a esa referencia; este registro no describe el estado de publicación actual.

La [matriz A1–A9](../ACCEPTANCE.md) está comprobada. El ensayo precede al [cierre técnico del 7 de diciembre de 2026](../CLOSURE.md), vinculado a a0d3002. No acredita despliegue público.

## Verificaciones

- npm run verify: tipos, lint, 16 unitarias, compilación API/React y revisión automatizada.
- npm run test:integration: 56 pruebas correctas sobre p12_test, incluidas las carreras, fallos y revocaciones de confirmación y accesos.
- npm run test:install: copia nueva del candidato completo, npm ci, build de producción y ensayo funcional con base vacía.
- npm run db:reconcile: 13 productos de desarrollo y cero diferencias al finalizar.
- npm audit --json: cero vulnerabilidades.
- scripts/demo-proof.ts: consultas independientes y aserciones por fase de la demostración.
- scripts/demo-loading.ts y browser-native.ps1: observación real del estado de carga, con bloqueo de prueba liberado y cero filas modificadas.

El detalle privado permanece en .local/evidence/delivery-4. El [recibo sanitizado](entrega-4.json) identifica resultados, archivos, bytes y recursos servidos. Los recibos originales de inventario, reservas y confirmación/accesos no se reescriben.

## Instalación limpia

scripts/clean-validation.mjs copia todos los archivos propios actuales incluidos los nuevos sin publicar, normalizando solo CRLF→LF. Excluye Git, node_modules, builds, .env, .local y datos de desarrollo. Genera nuevas contraseñas ficticias en memoria; reutiliza las credenciales privadas de roles del clúster sin copiarlas como archivos.

En esa copia se ejecutan npm ci y build con NODE_ENV=production. clean-install.ts exige p12_clean en 127.0.0.1:55432 y propietario p12_migrator, comprueba vacío, aplica tres migraciones y seed y verifica p12_runtime. Inicia su propio proceso en 127.0.0.1:3001, con APP_ORIGIN y DEV_ORIGIN alineados. Comprueba los bytes de React servidos, login, entrada 10, reserva 3, confirmación 7/0/7 y conciliación.

La repetición de migraciones aplica cero nuevas y el seed conserva todas las tablas, incluidos usuarios, sesiones, auditoría y libro. Tras detener y arrancar el proceso, la sesión y la respuesta idempotente persisten sin salidas o terminales nuevos. El proceso de validación se cierra al terminar y no sustituye al de desarrollo. La guarda se ejecutó además sobre la base ya poblada: rechazó el ensayo antes de mutar y conservó productos, movimientos y saldos.

Los ajustes del ensayo corrigieron comparación textual de objetos JSONB y un plazo demasiado corto de arranque en frío. La comparación final usa valores profundos y espera hasta 30 segundos, verificando el aviso del proceso propio y su HTTP.

Se conserva el ensayo histórico como p12_clean_archive_20261207153000. Los intentos fallidos posteriores se conservan como p12_clean_archive_20261207153500 y p12_clean_archive_20261207154000. Cada archivo mantiene OID, propietario y contenido comprobados antes/después, junto con dump privado, SHA-256 y catálogo legible. Ninguna base anterior se borró. El recurso final p12_clean comenzó vacío y conserva el ensayo V1 correcto. El alcance es preparación de aplicación/base sobre el servidor existente; no reinstalación del servidor ni restauración del dump.

## Demostración y correcciones

La demostración final utiliza productos V1-A-1796654538193 y V1-B-1796654538193, creados desde React:

| Paso | A F/R/D | B F/R/D | Libro |
| --- | --- | --- | --- |
| Entradas | 10/0/10 | 8/0/8 | Dos IN |
| Reserva 3/2 | 10/3/7 | 8/2/6 | Sin cambios |
| Confirmación | 7/0/7 | 6/0/6 | Dos OUT enlazados |
| Segunda reserva de A | 7/2/5 | 6/0/6 | Sin cambios |
| Cancelación | 7/0/7 | 6/0/6 | Sin cambios |
| Compensación de salida de A | 10/0/10 | 6/0/6 | Un IN enlazado |

La primera reserva permanece CONFIRMED. Administración creó una cuenta ficticia, se observó su sesión ADMIN, se cambió a SALES desde React y se corroboraron cero sesiones tras revocar y rol Comercial en un nuevo acceso.

Un ensayo auxiliar previo se conserva como fallido corregido: sus movimientos y compensaciones no se editaron ni borraron. El controlador nativo se ajustó para desplazamiento por rueda y selección de dirección/rol con poscondición, y la demostración final se repitió con datos nuevos y cinco movimientos exactos. No fue una modificación de reglas del producto.

También se conservan evidencias de error de negocio, vacío, carga y fallo real de red. La intención pendiente sobrevivió a la recarga y se reintentó sin duplicar la entrada. El recorrido usó la ventana de proyectos verificada; no Playwright ni eventos DOM. La pestaña auxiliar propia de extensión se cerró al terminar.

## Correspondencia y revisión

Los 24 artefactos generados coinciden byte a byte entre build local con LF y compilación limpia. La fuente del servicio de reservas contenía CRLF dentro de un literal SQL; se respeta LF de .gitattributes al compilar y se mantiene intacto el recibo histórico que usaba CRLF.

El recibo final registra inventario del candidato, SHA-256 de bytes exactos y huella LF declarada, versiones, migraciones y recursos HTTP realmente servidos. Los materiales documentales finales y herramientas de interfaz se distinguen de los módulos ejecutados en instalación; sus cambios no se atribuyen al commit de partida.

Revisión editorial automatizada y contextual del conjunto de archivos propios, interfaz, comentarios, instrucciones, metadatos, scripts y materiales finales. No se revisa ni modifica historial o publicaciones remotas. Credenciales, sesiones, datos y respaldos permanecen privados.

TLS público y el adaptador CDP opcional no se ejecutaron y no son requisitos del cierre de esta V1 local. No quedan criterios A1–A9 pendientes en el entorno documentado.

Esta guía conserva resultados históricos. Su recibo JSON original mantiene bytes, nombres internos y referencias al commit de validación; las rutas anteriores se pueden consultar en ese commit. Las verificaciones posteriores se registran en [estado](../STATUS.md).
