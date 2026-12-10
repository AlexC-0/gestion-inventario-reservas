# Inventario: catálogo, movimientos y persistencia

Entorno: Windows x64, Node 24.13.0, npm 11.6.2 y PostgreSQL 18.7. Fecha 2026-12-07, Europe/Madrid. Datos ficticios; no se publican credenciales, cookies o tokens.

El [recibo JSON](entrega-1.json) resume resultados. Los registros completos de integración, instalación, conciliación y captura están en .local/evidence. Se conservan en su entorno local; no son prerrequisitos de ejecución del código.

| Comando o ejecución | Base | Esperado | Observado / conclusión |
| --- | --- | --- | --- |
| npm install | No aplica | Dependencias compatibles y lockfile | Instalación correcta; 0 vulnerabilidades |
| npm run db:up; npm run db:bootstrap | Clúster de inventario, puerto 55432 | Proceso propio y roles separados | PostgreSQL real 18.7 operativo |
| npm run db:migrate; npm run db:seed | p12_dev | Esquema y datos ficticios trazables | Una migración inicial; tres cuentas y dos productos con movimientos |
| Repetición de migración y seed | p12_dev | Cero migraciones nuevas y actividad conservada | Cero migraciones; SKU web mantiene 7/0/7 y dos movimientos |
| npm run verify | No usa persistencia para reglas | Tipos, lint, dominio, build y revisión correctos | 12 pruebas y builds de API/web correctos |
| npm run db:test:prepare; npm run test:integration | p12_test | Permisos, validaciones, reintentos, concurrencia, rollback y seguridad | 14 escenarios correctos; guardas rechazan desarrollo |
| npm run test:install | p12_clean | Base vacía, migración, seed, arranque y repetición | HTTP y web 200; dos movimientos, 30 físicas antes/después |
| Playwright conectado y npm run app:restart | p12_dev | React 10−3 y persistencia tras reinicio real | 7/0/7, dos movimientos y sesión persistidos |
| npm run db:reconcile | p12_dev | Libro igual a existencias; reservado cero | Todos los productos conciliados |
| npm audit | No aplica | Dependencias sin avisos conocidos | Cero vulnerabilidades en la ejecución registrada |

## Solapamiento real

La conexión de control mantiene SELECT FOR UPDATE sobre el stock de un producto aislado. Diez peticiones HTTP usan el pool de ejecución con conexiones diferentes. Antes de liberar el bloqueo, se consulta pg_stat_activity con el mismo rol mínimo que las peticiones y se registran siete procesos con wait_event_type=Lock y su grafo de bloqueantes.

Después de liberar: tres respuestas 201 y siete 409 con INSUFFICIENT_STOCK; F=1, R=0, una entrada y tres salidas. No se cuentan errores de infraestructura como conflictos.

Otro escenario mantiene el mismo bloqueo e inicia dos solicitudes con una misma clave nueva. Se observan dos procesos esperando, uno en el INSERT de la clave y otro en existencias. Ambos devuelven 201 con el mismo ID y queda un único movimiento de cinco unidades.

## Atomicidad y permisos

Un trigger exclusivo de p12_test falla antes de insertar un movimiento, después de actualizar el saldo. La respuesta es 500 sin detalle SQL; saldo, libro y clave se revierten. Retirado el trigger en finally, el mismo intento termina con un solo efecto.

El timeout de bloqueo produce 503 y tampoco deja clave huérfana. Se comprueban CHECK con el rol de ejecución y se intentan UPDATE/DELETE del libro y auditoría: PostgreSQL devuelve 42501. El rol no es superusuario, propietario ni miembro del migrador.

## Navegador

Conexión existente Chromium Extension-Bridge, una sola pestaña conservada. Login de Operaciones, producto ficticio WEB-1796642512114, entrada 10, salida 3, historia y saldos 7/0/7. Se reinicia el proceso API de inventario registrado, se recarga y se consultan de nuevo los mismos datos. También se verifican logout/login y ausencia de controles de escritura para Comercial; los rechazos de servidor se prueban por API directa.

Los formularios se activan con Enter. El puente mantiene document.visibilityState=hidden y el clic normal agota su espera de estabilidad; se usa clic forzado o dispatchEvent para navegación. No se presenta esto como prueba completa del puntero en primer plano. Las condiciones esperan texto, elementos y respuestas; no hay pausas arbitrarias.

Captura privada sin secretos: .local/evidence/browser.png. El adaptador npm run test:web para CDP existente no se ejecutó con este puente. La cookie Secure se ejercitó con configuración HTTPS mediante integración HTTP, sin afirmar un despliegue TLS.

## Revisión editorial

Se revisan README, documentación, AGENTS.md, código, comentarios, interfaz, metadatos, scripts y mensajes propuestos. Ese registro describe el estado de la validación inicial, no el remoto ni HEAD de la revisión actual. El lockfile conserva identificadores funcionales y licencias legítimas de dependencias.

La revisión automatizada se complementa con lectura contextual para detectar atribuciones o relatos personales indirectos. Secretos locales, datos del clúster, sesiones y registros privados están ignorados por Git.

Esta guía conserva resultados históricos. Su recibo JSON original mantiene bytes, nombres internos y referencias al commit de validación; las rutas anteriores se pueden consultar en ese commit. Las verificaciones posteriores se registran en [estado](../STATUS.md).
