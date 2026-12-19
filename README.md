# Gestión de inventario y reservas de existencias

Inventario y reservas para un único equipo, con datos ficticios. React permite mantener catálogo, registrar entradas/salidas, reservar varias líneas, confirmar o cancelar reservas, compensar movimientos y administrar accesos. PostgreSQL conserva el libro y las auditorías.

**Estado:** V1 cerrada técnicamente el 7 de diciembre de 2026 sobre el commit a0d3002e8008fcff9db438e333f463586e932b3d. La [matriz A1–A9](docs/ACCEPTANCE.md) está satisfecha en el entorno local documentado, sin pendientes bloqueantes. [Acta de cierre](docs/CLOSURE.md). Las ampliaciones requieren una decisión independiente.

## Demostración para visitantes

En [la demostración local](http://127.0.0.1:3100) se puede explorar el almacén sin credenciales, reservar varias referencias y comprobar qué ocurre al confirmar o cancelar. Cada visita cuenta con un catálogo ficticio independiente. Hay dos plazas y cada sesión dura 30 minutos por defecto.

La aplicación ordinaria mantiene el acceso de equipo en el puerto 3000. La demostración está desactivada por defecto y tiene su propio arranque. Consulta la [preparación en Windows](docs/DEMONSTRATION.md), la [ejecución en contenedores Linux](docs/CONTAINERS.md) en http://127.0.0.1:3200 o la [configuración de alojamiento gratuito](docs/HOSTING.md).

## Entorno

Windows x64, Node 24.13.0 LTS, npm 11.6.2 y PostgreSQL 18.7 portable oficial. Fastify 5.12.8, pg 8.23.1, node-pg-migrate 9.0.1, React 19.3.1, Vite 8.4.1 y TypeScript 6.0.3. Versiones exactas y un único package-lock.json; esta revisión conserva las dependencias.

PostgreSQL es un proceso exclusivo de inventario en 127.0.0.1:55432. Binarios, datos, secretos y registros permanecen en .local y .env, ignorados por Git. No exige un servicio de Windows ni modificar WSL.

## Instalación nueva

Desde la raíz, en PowerShell:

~~~powershell
npm ci
npm run local:configure
npm run db:up
npm run db:bootstrap
npm run db:migrate
npm run db:seed
npm run build
npm start
~~~

Abre http://localhost:3000. La descarga inicial verifica SHA-256 del archivo oficial del distribuidor. local:configure genera secretos aleatorios una sola vez; si .env existe, lo conserva y se detiene. .env.example contiene valores ilustrativos.

| Cuenta ficticia inicial | Rol | Variable privada |
| --- | --- | --- |
| operaciones | Operaciones | DEMO_OPERATIONS_PASSWORD |
| comercial | Comercial | DEMO_SALES_PASSWORD |
| administracion | Administración | DEMO_ADMIN_PASSWORD |

bootstrap crea únicamente p12_dev, p12_test y p12_clean y los roles propios p12_migrator y p12_runtime. No cambia contraseñas existentes. El propietario aplica migraciones; la aplicación comprueba el rol mínimo al arrancar. El seed conserva actividad.

## Uso y reglas

npm run db:up y npm start reanudan el entorno. npm run app:start, app:restart y app:stop gestionan solo el proceso registrado, verificando ruta y PID. db:status y db:stop no borran datos.

npm run dev inicia API en 127.0.0.1:3000 y Vite en 127.0.0.1:5173 con proxy /api. No se ejecuta a la vez que npm start. La API sirve el build de React y limita HTTP a desarrollo local; HTTPS configura cookie Secure.

Físico F suma deltas del libro; reservado R suma líneas ACTIVAS; disponible D=F-R. Siempre 0≤R≤F≤1.000.000.000. Cantidades enteras entre 1 y 1.000.000, de 1 a 50 productos distintos por reserva. No hay consumos parciales, edición de saldos, reapertura ni borrado histórico.

| Rol | Acciones |
| --- | --- |
| Comercial | Consulta de equipo; crear reservas y confirmar/cancelar las propias |
| Operaciones | Catálogo, movimientos y compensaciones; consulta de reservas y conciliación |
| Administración | Todas las capacidades; reservas de cualquier creador y gestión de accesos |

El SKU es permanente; desactivar productos exige F=R=0. Los movimientos muestran dirección, origen manual/confirmación/compensación y referencias históricas.

## Reservas, confirmación y compensación

Comercial crea una reserva multilínea con motivo y disponibilidad consultada. Reservar 3 sobre 10 produce 10/3/7. Confirmar reduce físico y reservado conjuntamente: 7/0/7, con una salida enlazada por línea y un evento terminal. La disponibilidad no se descuenta otra vez.

Cancelar solo libera R. Repetir el mismo terminal tiene éxito sin repetir efectos; cruzar terminales devuelve 409. Administración puede resolver reservas de cuentas desactivadas.

Operaciones compensa desde el historial, con motivo y cantidad completa del original. El delta se invierte, R no cambia y el original permanece. No puede compensarse otra compensación ni el mismo original dos veces. Una corrección negativa exige D suficiente; una positiva respeta el máximo físico. El producto debe estar activo.

Compensar una salida confirmada corrige F y conserva la reserva CONFIRMADA, sin recrear retenciones. El detalle conserva salida y compensación enlazadas.

Las intenciones pendientes de movimiento, creación, cancelación, confirmación y compensación usan espacios separados por actor y operación en sessionStorage, sin credenciales. Ante respuesta perdida se reintenta cuerpo y clave originales; el descarte es explícito. Tras éxito o replay se consultan saldos actuales.

## Usuarios y sesiones

Administración dispone de listado paginado, alta, cambio de nombre visible, rol, activación y nueva contraseña. El usuario de acceso es inmutable; no hay registro público ni recuperación por correo.

Las nuevas contraseñas exigen 16–256 caracteres y scrypt con sal aleatoria. No se muestran hashes ni se guardan secretos en intenciones, operaciones, auditorías o almacenamiento del navegador. Los campos protegidos se vacían antes de esperar la respuesta.

Cambiar rol, activación o contraseña revoca todas las sesiones del usuario en la misma transacción que el cambio y su auditoría. Una petición posterior recibe 401; un nuevo login aplica el rol vigente. El autocambio que revoca la sesión devuelve al acceso. No se permite quitar al último administrador activo, incluso entre dos instancias concurrentes.

Los comandos de acceso no memorizan cuerpos con contraseñas ni sus huellas rápidas y no se reintentan automáticamente. Ante respuesta incierta se consulta el directorio/auditoría antes de repetir.

## API principal

Todas las escrituras autenticadas requieren origen permitido y CSRF. Las claves de inventario y reservas comparten ámbito actor+clave.

| Contrato | Uso |
| --- | --- |
| POST /api/products/:id/movements | type, quantity, reason; Idempotency-Key |
| GET /api/products/:id/history | Historial paginado con origen y referencias |
| POST /api/reservations | reason, lines [{productId,quantity}]; Idempotency-Key |
| GET /api/reservations | page, limit 10/20/50, status y scope mine/team |
| GET /api/reservations/:id | Cabecera, líneas, eventos, salidas y saldos |
| POST /api/reservations/:id/cancel | reason; Idempotency-Key |
| POST /api/reservations/:id/confirm | reason; Idempotency-Key |
| POST /api/movements/:id/compensate | Solo reason; Idempotency-Key |
| GET /api/users | Administración; page, 20 elementos |
| POST /api/users | username, displayName, role, active, password |
| PATCH /api/users/:id | displayName, role, active |
| POST /api/users/:id/password | password |
| GET /api/users/:id/audit | Administración; auditoría paginada |
| GET /api/reconciliation | Operaciones/Administración; resumen y diferencias |

Los roles se verifican en servidor antes de replay y después de esperar bloqueos. Una clave exitosa con otra solicitud devuelve 409; un fallo no deja clave huérfana.

## Verificación

~~~powershell
npm run verify
npm run db:test:prepare
npm run test:integration
npm run db:reconcile
npm audit
~~~

El cierre histórico acredita 16 unitarias y 56 pruebas PostgreSQL (33 de inventario/reservas y 23 de confirmación, compensación y accesos). Los recuentos de la revisión actual se registran por separado en [estado](docs/STATUS.md). verify ejecuta tipos, lint, unitarias, builds y revisión automatizada; integración exige p12_test verificada. No trunca ni limpia bases inferidas.

La conciliación de la aplicación y del comando compara libro, reservas activas, saldos y trazas en una instantánea REPEATABLE READ READ ONLY. No corrige datos; el comando falla ante diferencias.

La demostración completa de la V1 se verificó en React con entrada nativa y contraste SQL independiente. Incluye creación A/B, entradas, reserva, confirmación, cancelación, compensación y revocación; también carga, vacío, error y recuperación tras fallo de red. [Demostración y aceptación](docs/ACCEPTANCE.md), [evidencia de instalación y aceptación](docs/evidencias/INSTALACION_Y_ACEPTACION.md).

npm run test:install verifica la versión actual mediante copia completa del candidato, npm ci, build, base vacía y proceso API/React real. Consulta el procedimiento siguiente. Las comprobaciones opcionales test:web y test:web:reservations requieren una conexión local previamente verificada y no se ejecutaron.

## Estructura y documentación

apps/api contiene servicios transaccionales y migraciones; apps/web, pantallas y recuperación de intenciones; sql/reconcile.sql, conciliación; tests, reglas y pruebas HTTP/PostgreSQL; scripts, herramientas locales.

Consulta [reglas V1](docs/PROJECT_BRIEF.md), [decisiones y explicación práctica](docs/DECISIONS.md) y [estado](docs/STATUS.md). Las guías de [inventario](docs/evidencias/INVENTARIO.md) y [reservas](docs/evidencias/RESERVAS.md) conservan sus resultados históricos y enlazan los recibos originales.

## Repetir la instalación limpia

El clúster propio debe estar activo y las variables CLEAN_DATABASE_URL y CLEAN_MIGRATION_DATABASE_URL configuradas localmente. El ensayo usa p12_clean y el puerto HTTP 3001, con origen explícito http://127.0.0.1:3001, sin sustituir desarrollo en 3000.

Si p12_clean está vacía, ejecuta npm run test:install. Si contiene un ensayo propio anterior, consérvalo primero con un nombre de archivo único:

~~~powershell
$p12ArchiveName = 'p12_clean_archive_' + (Get-Date -Format yyyyMMddHHmmss)
npm run db:clean:archive -- "--archive=$p12ArchiveName"
npm run test:install
~~~

El archivador exige identidad de inventario, servidor y propietario esperados, ausencia de otras conexiones y nombre explícito. Genera un dump privado con hash y catálogo legible, conserva la base anterior con su OID y contenido y crea p12_clean nueva. Rechaza archivos existentes; no termina sesiones ajenas ni borra bases.

La copia limpia está en .local/validation; incluye archivos propios actuales y nuevos sin publicar, sin node_modules, builds o configuración privada. Normaliza únicamente CRLF→LF y conserva BOM. Genera nuevas contraseñas ficticias en memoria. Tras npm ci y build de producción, ensaya login, inventario, reserva confirmada, conciliación, repetición íntegra del seed y persistencia tras reinicio. El proceso de validación termina al finalizar; base y copia se conservan.

Esto acredita instalación de aplicación y base sobre el PostgreSQL existente, no reinstalación del servidor. El dump se verificó por catálogo/hash, sin restauración ensayada. No se acredita un despliegue TLS público.

## Demostración y materiales

[ACCEPTANCE.md](docs/ACCEPTANCE.md) describe el recorrido de tres roles y sus fases SQL. scripts/demo-proof.ts prepare --run=un-identificador-nuevo crea un manifest separado sin escribir inventario. Usa el mismo --run en todas sus fases; la creación exclusiva evita sobrescribir demostraciones.

La verificación de interfaz requiere una ventana autorizada, la pestaña de inventario existente, la URL local y el foco de entrada. Los controles de rol y dirección deben reflejar la opción elegida antes del envío.

La [ficha técnica](docs/TECHNICAL_PROFILE.md) contiene descripción para portfolio, límites y preguntas para defender el proyecto. La ficha no acredita publicación ni cambios en perfiles externos.

El recibo original vinculado al cierre se conserva como evidencia histórica. scripts/record-acceptance.mjs es su generador; no se vuelve a ejecutar para registrar actualizaciones documentales del cierre.

## Identidad pública y compatibilidad

La interfaz, la pestaña, la sonda GET /api/health y el arranque usan «Inventario y reservas». La sonda sigue consultando PostgreSQL y responde status=ok; sus consumidores locales comprueban HTTP satisfactorio, sin comparar el antiguo texto project. El marcador persistido resource_identity.project='P12', el esquema/roles, p12_session y p12.pending.* conservan sus contratos. Los nombres de workspaces y variables locales son identificadores técnicos compatibles.

Las instalaciones nuevas crean ALM-CUADERNO-001 y ALM-CAJA-001. Si existen P12-DEMO-001 o P12-DEMO-002, el seed usa esos productos y sus claves seed:v1:<sku>, sin renombrar, sobrescribir datos del usuario ni duplicar entradas. Las repeticiones conservan el catálogo y su actividad.

Los criterios de identificación de la ventana y de verificación del vínculo están en [las reglas operativas](AGENTS.md).

Los recibos JSON originales conservan sus bytes y rutas históricas. Las guías narrativas tienen nombres del dominio; las rutas antiguas incluidas en recibos se consultan en el commit allí identificado. Las nuevas verificaciones de integración e instalación usan .local/evidence/integration y .local/evidence/installation, sin sobrescribir los registros del cierre.
