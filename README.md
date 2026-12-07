# Gestión de inventario y reservas

Inventario P12 para un único equipo, con datos ficticios. React permite mantener catálogo, registrar entradas/salidas, reservar varias líneas, confirmar o cancelar reservas, compensar movimientos y administrar accesos. PostgreSQL conserva el libro y las auditorías.

**Estado:** entrega 3 comprobada localmente; V1 abierta. La entrega 4 cubre aceptación final, instalación limpia, demostración y correcciones sin ampliar funciones. Consulta [estado y evidencias](docs/STATUS.md).

## Entorno

Windows x64, Node 24.13.0 LTS, npm 11.6.2 y PostgreSQL 18.7 portable oficial. Fastify 5.12.8, pg 8.23.1, node-pg-migrate 9.0.1, React 19.3.1, Vite 8.4.1 y TypeScript 6.0.3. Versiones exactas y un único package-lock.json; entrega 3 no cambia dependencias.

PostgreSQL es un proceso exclusivo de P12 en 127.0.0.1:55432. Binarios, datos, secretos y registros permanecen en .local y .env, ignorados por Git. No exige un servicio de Windows ni modificar WSL.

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

verify ejecuta tipos, lint, 16 unitarias, builds y revisión automatizada. Integración ejecuta 56 pruebas con PostgreSQL real en p12_test verificada: 33 de regresión adaptadas y 23 de entrega 3. No trunca ni limpia bases inferidas.

La conciliación de la aplicación y del comando compara libro, reservas activas, saldos y trazas en una instantánea REPEATABLE READ READ ONLY. No corrige datos; el comando falla ante diferencias.

Los tres recorridos React de entrega 3 se ejecutaron con Windows UI Automation y entrada nativa Win32 en la pestaña P12 existente. SQL independiente corroboró confirmación, compensación y revocación. El puente Playwright quedó limitado; no se atribuyen estos recorridos a Playwright ni a eventos DOM. [Evidencia de entrega 3](docs/evidencias/ENTREGA_3.md).

npm run test:install usa p12_clean y rechaza borrarla si ya está preparada. La instalación vacía ejecutada en entrega 1 se conserva como evidencia histórica; la aceptación de instalación actual corresponde a entrega 4. Los adaptadores CDP opcionales test:web y test:web:reservations requieren un endpoint local ya existente y no se ejecutaron en esta entrega; nunca lanzan navegador.

## Estructura y documentación

apps/api contiene servicios transaccionales y migraciones; apps/web, pantallas y recuperación de intenciones; sql/reconcile.sql, conciliación; tests, reglas y pruebas HTTP/PostgreSQL; scripts, herramientas locales.

Consulta [reglas V1](docs/PROJECT_BRIEF.md), [decisiones y explicación práctica](docs/DECISIONS.md) y [estado](docs/STATUS.md). Las evidencias de entregas [1](docs/evidencias/ENTREGA_1.md) y [2](docs/evidencias/ENTREGA_2.md) se conservan sin reescribir.
