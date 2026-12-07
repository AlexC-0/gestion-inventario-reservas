# Gestión de inventario y reservas

Inventario operativo P12 para un único equipo, con datos ficticios. Las entregas 1 y 2 permiten iniciar sesión, mantener catálogo, registrar entradas/salidas, crear reservas multilínea y cancelarlas desde React con persistencia en PostgreSQL real.

**Estado:** entrega 2 comprobada; V1 abierta. Confirmación, compensaciones y gestión de usuarios corresponden a la entrega 3. El cierre completo queda para la entrega 4. Consulta [estado y evidencias](docs/STATUS.md).

## Entorno comprobado

Windows x64; Node.js 24.13.0 LTS; npm 11.6.2; PostgreSQL 18.7 portable oficial. Fastify 5.12.8, pg 8.23.1, node-pg-migrate 9.0.1, React 19.3.1, Vite 8.4.1 y TypeScript 6.0.3. Versiones exactas y un único package-lock.json.

PostgreSQL se ejecuta como proceso local exclusivo de P12 en 127.0.0.1:55432. Distribución, datos y registros están en .local, fuera de Git. No exige instalar un servicio de Windows. La descarga inicial verifica SHA-256 contra el archivo publicado por el distribuidor oficial.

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

Abre http://localhost:3000. El primer arranque de PostgreSQL descarga su archivo oficial; necesita conexión a Internet y espacio para el archivo y los binarios.

local:configure se ejecuta una sola vez: genera .env con secretos locales aleatorios. Si .env ya existe, se conserva y el comando se detiene. .env.example solo contiene valores ilustrativos. Las contraseñas de demostración se consultan localmente en .env; no se incluyen en documentación o capturas.

| Usuario ficticio | Rol | Variable privada |
| --- | --- | --- |
| operaciones | Operaciones | DEMO_OPERATIONS_PASSWORD |
| comercial | Comercial | DEMO_SALES_PASSWORD |
| administracion | Administración | DEMO_ADMIN_PASSWORD |

bootstrap crea únicamente p12_dev, p12_test y p12_clean y los roles p12_migrator y p12_runtime dentro del clúster P12. Nunca modifica credenciales de roles existentes. Las migraciones utilizan el propietario; la aplicación utiliza el rol mínimo y verifica su identidad al arrancar.

## Uso diario

~~~powershell
npm run db:up
npm start
~~~

Para desarrollo, npm run dev inicia API en 127.0.0.1:3000 y Vite en http://127.0.0.1:5173, con proxy /api. No ejecutes npm start y npm run dev a la vez.

El proceso registrado admite npm run app:start, npm run app:restart y npm run app:stop. Estos comandos comprueban su ruta y PID antes de detenerlo. npm run db:status consulta el clúster propio; npm run db:stop lo detiene sin borrar datos.

El servidor sirve también el build de React. Las escrituras exigen un origen configurado; no hay CORS abierto. HTTP se limita a localhost en desarrollo. En producción, APP_ORIGIN exige HTTPS y la cookie usa Secure.

## Demostración

1. Accede como Operaciones.
2. Crea un producto con SKU nuevo; empieza con F=R=D=0.
3. Registra entrada 10 con motivo.
4. Registra salida 3 con otro motivo.
5. Comprueba 7 físicas, 0 reservadas y 7 disponibles y sus dos movimientos.
6. Ejecuta npm run app:restart si usas el proceso registrado, recarga y abre el mismo producto.

Comercial consulta catálogo e historia. Operaciones y Administración pueden mantener catálogo y registrar movimientos. Una desactivación exige saldo cero; el SKU y el historial se conservan.

Cada movimiento pendiente conserva clave y cuerpo en sessionStorage, separados por usuario, sin credenciales. Ante un error de red, reintenta esa intención. Descartarla requiere una acción explícita: si se perdió la respuesta, consulta primero el historial para evitar iniciar otra intención equivalente.

## Reservas y cancelación

Comercial y Administración acceden a Reservas desde la navegación. Crear admite de 1 a 50 productos activos distintos, cantidades enteras de 1 a 1.000.000 y motivo. Se muestran físico, reservado y disponible. Las líneas se aceptan completas o se rechazan sin retenciones parciales.

El detalle conserva creador, fecha, cantidades e historia. Comercial cancela solo las propias; Administración puede cancelar cualquiera. Operaciones consulta en modo de solo lectura. Cancelar exige motivo, libera exactamente lo reservado y no mueve el físico; repetir la cancelación no libera dos veces ni añade eventos.

Para preparar dos productos nuevos ficticios con entradas 10/8, con la API activa:

~~~powershell
npm run demo:reservations
~~~

Accede como Comercial, reserva 3/2, consulta 10/3/7 y 8/2/6, y cancela: 10/0/10 y 8/0/8. La preparación conserva toda actividad anterior. El recorrido reutilizable está en scripts/browser-reservations.mjs; la evidencia real usa el puente de navegador existente, con sus límites documentados. npm run test:web:reservations admite únicamente una conexión CDP local ya existente y una pestaña P12; ese adaptador opcional no se ejecutó con el puente actual.

Las intenciones pendientes de creación y cancelación se guardan por actor y operación, separadas de cualquier movimiento pendiente. Ante conflicto se recarga disponibilidad sin modificar cantidades; ante respuesta perdida se reintenta con el mismo cuerpo y clave. Tras éxito o reproducción se consultan de nuevo estado y saldos actuales.

| Contrato | Uso |
| --- | --- |
| POST /api/reservations | Crear con reason y lines [{productId,quantity}]; Idempotency-Key obligatoria |
| GET /api/reservations | page y limit 10/20/50; status y scope mine/team opcionales |
| GET /api/reservations/:id | Cabecera, líneas, historia y saldos consultados |
| POST /api/reservations/:id/cancel | Cancelar con reason; Idempotency-Key obligatoria |

Las claves comparten el ámbito actor+clave con movimientos. Reordenar líneas o variar el caso de UUID conserva la huella; cambiar el contenido de una clave exitosa devuelve 409. No hay edición de líneas, reapertura ni acción de confirmación en esta entrega.

## Verificación

~~~powershell
npm run verify
npm run db:test:prepare
npm run test:integration
npm run db:reconcile
npm audit
~~~

verify incluye tipos de API/web/scripts/tests, lint, pruebas unitarias, builds y revisión automatizada de archivos propios. La integración usa TEST_DATABASE_URL, exige nombre e identidad p12_test y añade fixtures con UUID distintos; no limpia bases inferidas. Se ejecutan 16 unitarias y 33 de integración: 14 de regresión de inventario y 19 de reservas.

npm run test:install comprueba una instalación vacía en p12_clean, arranque HTTP en 3001 y repetición de migración/seed. Es deliberadamente conservador: si esa base ya tiene esquema, se detiene sin borrarlo. El primer ensayo completado queda en .local/evidence/clean-install.json. En este entorno ya está ejecutado.

El recorrido web vigente se ejecutó con el Playwright conectado mediante puente de extensión. [Evidencia de reservas y límites del navegador](docs/evidencias/ENTREGA_2.md). La [entrega 1](docs/evidencias/ENTREGA_1.md) conserva su evidencia histórica. scripts/browser-scenario.mjs conserva el recorrido reutilizable. npm run test:web admite únicamente un endpoint CDP local ya existente en P12_EXISTING_CDP_URL y una única pestaña P12 abierta; nunca lanza un navegador. Ese adaptador CDP no se ejecutó en este entorno, que usa el puente de extensión. Sin ese endpoint, falla de forma explícita.

## Estructura

- apps/api: rutas, sesiones, reglas, SQL transaccional y migración versionada.
- apps/web: interfaz y conservación de intenciones pendientes.
- scripts: configuración local, PostgreSQL, migración, seed, verificación e instalación.
- sql/reconcile.sql: conciliación física/reservada preagregada en una instantánea consistente; el comando falla si detecta diferencias y no las corrige.
- tests: reglas, seguridad e integración HTTP con PostgreSQL real.
- docs: alcance, decisiones, estado y evidencias sanitizadas.

Las [reglas V1](docs/PROJECT_BRIEF.md) y las [decisiones y explicación práctica](docs/DECISIONS.md) distinguen lo implementado de lo planificado.
