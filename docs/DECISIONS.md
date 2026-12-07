# Decisiones técnicas

## Entorno y versiones

P12 tiene raíz Git propia y datos ficticios propios. El entorno comprobado es Windows x64, Node 24.13.0 LTS y npm 11.6.2. npm workspaces organiza apps/api y apps/web; se fijan dependencias exactas y un lockfile.

Fastify 5.12.8 valida JSON Schema sin coerción de cantidades ni eliminación silenciosa de propiedades. pg 8.23.1 ejecuta SQL parametrizado con clientes explícitos. node-pg-migrate 9.0.1 aplica SQL versionado con bloqueo de migraciones y transacción única. React 19.3.1 y Vite 8.4.1 forman la interfaz. TypeScript 6.0.3 es compatible con typescript-eslint 8.74.0.

PostgreSQL 18.7 portable procede del archivo oficial EDB enlazado desde PostgreSQL. Se verificó SHA-256 ead0bbc27fb678fa24dcf86b738981323042abd073c744103bf7f3aed23f9a33. Se extraen solo binarios, bibliotecas y recursos del servidor. No es una emulación de PostgreSQL.

Docker está instalado pero su motor no arranca; WSL tiene LxssManager deshabilitado y Windows denegó su cambio por permisos administrativos. Se usa el proceso portable local, sin necesidad de cambiar esos servicios. El control de arranque redirige handles a un registro privado para evitar que Windows deje esperando al proceso de preparación.

Referencias oficiales consultadas:

- [Fastify: validación](https://fastify.dev/docs/latest/Reference/Validation-and-Serialization/).
- [node-postgres: transacciones y cliente único](https://node-postgres.com/features/transactions).
- [node-pg-migrate: API](https://salsita.github.io/node-pg-migrate/api).
- [PostgreSQL 18: bloqueos](https://www.postgresql.org/docs/18/explicit-locking.html).
- [PostgreSQL: distribución Windows](https://www.postgresql.org/download/windows/).
- [Node.js 24: crypto y scrypt](https://nodejs.org/docs/latest-v24.x/api/crypto.html).
- [React](https://react.dev/learn), [Vite](https://vite.dev/guide/) y [Playwright: aserciones](https://playwright.dev/docs/test-assertions).

## Persistencia y permisos

La migración crea usuarios, sesiones, productos, existencias, operaciones idempotentes, movimientos y auditoría de catálogo. No crea tablas de reservas o compensaciones.

El rol migrador es propietario y el de ejecución no es superusuario, propietario ni miembro del migrador. El arranque verifica proyecto, base, identidad y privilegios. Ejecución puede insertar movimientos y auditoría y no puede modificarlos o borrarlos; tampoco puede cambiar SKU, borrar productos o editar usuarios. Las restricciones y permisos se probaron con el rol real.

El alta inserta producto, fila de existencias cero y auditoría atómicamente. Editar o desactivar bloquea existencias antes de releer estado y exige F=R=0 para desactivar. El saldo no está expuesto como una escritura del API.

## Transacciones y contención

En apps/api/src/inventory/service.ts, recordMovement reclama primero UNIQUE(actor_id,key), bloquea stock con SELECT FOR UPDATE y después relee el estado del producto y aplica nextPhysical. El orden común futuro es clave, productos por UUID ascendente y reserva existente, seguido de relectura y cambios.

Una lectura sin FOR UPDATE permitiría que dos peticiones vieran F=10, aprobaran cada una una salida de 7 y compitieran al escribir. El bloqueo serializa esa decisión: la segunda lee el saldo ya confirmado y reevalúa F-R.

apps/api/src/db.ts obtiene un cliente del pool y lo utiliza para BEGIN READ COMMITTED, reclamación, bloqueo, actualización, inserción del movimiento, respuesta idempotente y COMMIT. Ante error, ROLLBACK; siempre se libera el cliente. lock_timeout es 3 segundos. Deadlock y serialización permiten como máximo dos reintentos completos adicionales; no se repiten sentencias de una transacción abortada ni conflictos de negocio.

La prueba mantiene el bloqueo desde una conexión diferente y observa pg_stat_activity con el mismo rol mínimo de ejecución. La observación no necesita permisos adicionales sobre sesiones ajenas. Se registran múltiples procesos en espera antes de liberar el bloqueo, y una segunda prueba observa la espera en el INSERT de la clave UNIQUE.

Ejemplo para modificar el test de contención: antes de ejecutar, con entrada 14, diez solicitudes de salida 3 y claves distintas, se calcula floor(14/3)=4 éxitos, 10-4=6 conflictos, físico 14-4×3=2 y cinco movimientos en total. Cambiar solo el escenario correspondiente en tests/integration/inventory.test.ts, su entrada, expectativas y título. Mantener el bloqueo de control y las comprobaciones de solapamiento.

## Idempotencia

La huella incluye método, recurso UUID normalizado y cuerpo validado con campos en orden estable. Conserva los valores de las cadenas: cambiar espacios del motivo también produce conflicto tras un éxito. Claves de actores distintos están aisladas.

INSERT ON CONFLICT coordina la reclamación. Solo se confirma la respuesta de éxito; un trigger de restricción diferido impide confirmar operaciones incompletas. Si hay rollback desaparecen clave y cambios. Un éxito repetido devuelve la misma respuesta; una petición diferente con la misma clave devuelve 409. El API autoriza con usuario activo y rol vigente antes de consultar la respuesta guardada.

La transacción evita saldos y movimientos parciales. La idempotencia evita ejecutar dos veces una intención ya confirmada cuando se reintenta. Dos claves distintas representan dos intenciones, aunque sus cantidades coincidan.

La interfaz conserva la intención pendiente antes de enviar y solo la retira tras éxito confirmado o descarte explícito. Tras éxito consulta de nuevo las existencias: la respuesta guardada puede contener el saldo histórico de aquel movimiento.

## Sesiones y seguridad

Contraseñas con scrypt asíncrono: N=131072, r=8, p=1, maxmem=256 MiB; sal de 16 bytes y clave de 64 bytes. El formato guarda parámetros, sal y hash, y compara con timingSafeEqual. Las pruebas ejercitan el coste completo.

Sesiones opacas aleatorias de 32 bytes; PostgreSQL guarda únicamente el hash del token y del CSRF. El CSRF se deriva del secreto de sesión con separación de propósito y se devuelve solo en la consulta autenticada. Cookie HttpOnly, SameSite=Strict, vencimiento y revocación en logout. Secure en HTTPS; HTTP solo en localhost de desarrollo.

Escrituras autenticadas exigen CSRF y origen permitido; login también exige origen. El login admite 10 intentos/IP/15 minutos, sin servicio auxiliar. Cada petición consulta usuario activo y rol vigente. No se registran secretos ni detalles SQL y los errores incluyen código e identificador de petición.

## Pruebas y límites

La integración usa solo p12_test con identidad SQL comprobada; las pruebas no truncan ni eliminan actividad. Los fixtures del límite de saldo y de fallos SQL son privados de esa base y se restauran en finally. Un trigger temporal provoca error después del UPDATE de existencias y antes del INSERT de movimiento; el reintento conserva un único efecto.

p12_clean acreditó una base vacía, migración, seed, HTTP y repetición sin cambios; se conserva y el ejecutor rechaza presentarla otra vez como vacía. La conciliación usa REPEATABLE READ READ ONLY y SQL independiente.

El recorrido React se ejecutó sobre p12_dev con un SKU ficticio nuevo y conservado. El puente Chromium mantiene la página en segundo plano: los formularios se activaron con Enter; la navegación utilizó clic forzado o dispatchEvent al no recibir la señal de estabilidad del clic normal. No se acredita una prueba completa del puntero en primer plano. Se observaron F/R/D e historia, sesión y datos después del reinicio real del proceso API, y los controles de Comercial.

El adaptador CLI para una conexión CDP existente queda disponible y no se ejecutó. No hay despliegue público ni terminación TLS real ensayada; Secure se comprobó en integración HTTP inyectada con configuración HTTPS. Reservas, compensaciones, administración y cierre V1 siguen en su entrega prevista.
