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

La migración inicial de entrega 1 crea usuarios, sesiones, productos, existencias, operaciones idempotentes, movimientos y auditoría de catálogo. La migración de entrega 2 añade reservas, líneas y eventos. La tercera añade confirmaciones, referencias de movimientos y auditoría de accesos.

El rol migrador es propietario y el de ejecución no es superusuario, propietario ni miembro del migrador. El arranque verifica proyecto, base, identidad y privilegios. Ejecución puede insertar movimientos y auditoría y no puede modificarlos o borrarlos; tampoco puede cambiar SKU, borrar productos o cambiar identidad/username de usuarios. Entrega 3 concede únicamente INSERT y UPDATE de nombre visible, rol, activación y hash para la administración autenticada. Las restricciones y permisos se probaron con el rol real.

El alta inserta producto, fila de existencias cero y auditoría atómicamente. Editar o desactivar bloquea existencias antes de releer estado y exige F=R=0 para desactivar. El saldo no está expuesto como una escritura del API.

## Transacciones y contención

En apps/api/src/inventory/service.ts, recordMovement reclama primero UNIQUE(actor_id,key), bloquea stock con SELECT FOR UPDATE y después relee el estado del producto y aplica nextPhysical. El orden común es clave, productos por UUID ascendente y reserva existente, seguido de relectura y cambios.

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

El adaptador CLI para una conexión CDP existente queda disponible y no se ejecutó. No hay despliegue público ni terminación TLS real ensayada; Secure se comprobó en integración HTTP inyectada con configuración HTTPS. La evidencia histórica de entrega 1 se conserva. Reservas y cancelación se verifican en entrega 2. La entrega 3 añade las funcionalidades descritas al final; el cierre V1 corresponde a entrega 4.

## Reservas multilínea y cancelación — entrega 2

La nueva migración 1796648400000_reservations.sql añade cabecera, líneas y eventos, conservando la migración inicial y los datos anteriores. La cabecera guarda creador y motivo, estado y metadatos de cancelación. Las líneas tienen unicidad reserva/producto y cantidades restringidas. Los eventos tienen creación única y un índice parcial impide dos terminales para una reserva. No hay triggers nuevos de reglas coordinadas.

El rol de ejecución solo inserta/consulta estas tablas y actualiza estado, cancelled_by, cancelled_at y cancel_reason de cabecera. No puede cambiar creador, motivo original, líneas o eventos, ni borrarlos. verifyRuntimeIdentity comprueba también estos privilegios al arrancar.

### Una reserva no es una salida

Con físico diez, reservar tres produce 10/3/7. Los productos siguen en el almacén; solo cambia su disponibilidad. Cancelar pasa a 10/0/10 y no genera una entrada, porque no volvió ninguna unidad física. La confirmación de entrega 3 reduce F y R, como se explica más adelante.

### Bloqueo y atomicidad

apps/api/src/reservations/rules.ts normaliza UUID a minúsculas, rechaza duplicados por distinto caso y ordena productos. El orden de líneas del cuerpo no altera la huella de creación.

En createReservation, de reservations/service.ts, se reclama la clave y lockStock ejecuta ORDER BY product_id FOR UPDATE antes de decidir disponibilidad. La actividad de productos se relee con las existencias bloqueadas. Se comprueban todas las líneas antes del primer cambio; cabecera, retenciones, líneas, evento y respuesta idempotente se confirman juntos. Un fallo posterior a retener tampoco deja una reserva parcial: transaction revierte todo.

Cancelar usa una lectura inicial sin bloqueo para comprobar acceso. El orden de bloqueos se conserva: clave, existencias por UUID y después cabecera FOR UPDATE. Se revalidan usuario, rol, propiedad y estado. UUID de producto no se modifica, por lo que la columna de orden es estable. Este orden común evita que dos reservas con cuerpos inversos adquieran filas en secuencias opuestas. Las salidas y la edición de catálogo siguen bloqueando stock y usando F-R.

ACTIVA libera cantidades exactas y añade un evento; CANCELADA devuelve éxito sin modificar saldos, líneas, motivo original o eventos. Cancelar CONFIRMADA devuelve 409. La acción de confirmación se añade en entrega 3. Si una retención no alcanza la cantidad histórica, se rechaza la cancelación en lugar de reparar el dato automáticamente.

### Idempotencia compartida y presentación

apps/api/src/operations.ts extrae la misma reclamación UNIQUE(actor_id,key) para movimientos y reservas. La huella incluye método, recurso y cuerpo canónico; cancelar usa su recurso explícito. Reutilizar la clave de un movimiento en una reserva, o de una creación en cancelación, devuelve 409. Solo se guardan éxitos en la misma transacción; los rechazos no consumen clave.

La autorización se comprueba antes de responder desde la memoria persistente y de nuevo después de esperas relevantes. Un cambio de rol o activación y la propiedad siguen siendo efectivos aunque exista una respuesta guardada.

Las cancelaciones con claves distintas pueden memorizar resultados de éxito distintos para la misma reserva; el estado bloqueado y la unicidad del evento aseguran una única liberación. La respuesta de una creación repetida puede seguir mostrando ACTIVE después de cancelar. React consulta el detalle y las existencias actuales tras el éxito o replay.

reservation-pending.ts guarda creación y cancelación en claves de sessionStorage separadas por actor y operación. Conserva el cuerpo y UUID de intención al recargar sin tocar p12.pending.<actor> de movimientos. Un conflicto actualiza disponibilidad y conserva cantidades; el descarte de una intención requiere una acción explícita.

### Conciliación de fuentes

sql/reconcile.sql agrega movimientos y líneas de reservas ACTIVAS en CTE independientes antes de unirlas a stock. Así dos movimientos y tres líneas no se convierten en seis aportaciones. Compara F contra libro, R contra retenciones activas, D contra F-R e invariantes en REPEATABLE READ READ ONLY.

apps/api/src/reconciliation.ts comparte el lector y assertReconciled con el ejecutor y las pruebas. Las discrepancias hacen fallar el comando y se muestran; nunca se escriben correcciones. La integración induce y restaura una diferencia para comprobar esa salida de error.

La entrega 2 conserva la evidencia histórica de entrega 1. Los hashes nuevos identifican archivo y bytes exactos. El lockfile histórico se registró con CRLF y Git almacena LF normalizado; se compara su contenido con ese criterio sin atribuir una actualización de dependencias.

### Verificación de entrega 2

Se ejecutaron 16 unitarias y 33 de integración PostgreSQL: 14 de regresión de inventario y 19 de reservas. Incluyen 50 líneas, máximo de cantidades, veinte reservas concurrentes, carrera con salida, claves compartidas, cancelaciones solapadas, rollback, propiedad, revocación, permisos nativos y conciliación.

El recorrido de React se ejecutó con Chromium Extension-Bridge en su pestaña autorizada, usando fill, selectOption y dispatchEvent. El motivo conservado del textarea recibió aria-label explícito para estabilizar su nombre accesible. El resultado funcional se corroboró con SQL independiente. La interacción íntegra de puntero/teclado nativos y el adaptador CDP opcional no se acreditan. En ese corte quedaron pendientes confirmación, compensación y administración. La entrega 3 se describe a continuación; la V1 permanece abierta.

## Confirmación y compensación — entrega 3

transitionReservation comparte el cliente de transaction con saldos, libro, cabecera, evento y respuesta idempotente. El orden sigue siendo clave, stock por UUID y cabecera. La autorización se relee con el usuario bloqueado después de esperar.

Confirmar q resta q tanto de F como de R en el mismo UPDATE: (F-q)-(R-q)=F-R. Esto respeta el CHECK intermedio y conserva D. Cada línea crea exactamente un OUT de origen CONFIRMATION con FK compuesta a reserva, línea, producto y cantidad. Un índice único sobre reservation_line_id protege también la persistencia.

Dos claves distintas no consumen dos veces: la segunda espera stock/cabecera y relee CONFIRMED, por lo que solo memoriza el éxito sin nuevas salidas ni eventos. Confirmar una cancelada o cancelar una confirmada devuelve 409. Los terminales nunca se reabren.

Cancelar libera retenciones todavía activas; compensar corrige el libro físico con un movimiento opuesto completo. compensateMovement reclama clave, bloquea stock, exige producto activo y comprueba que no exista compensación. La referencia única al original coordina intentos con claves distintas; la FK compuesta conserva producto y cantidad. R permanece intacto y nextPhysical comprueba disponibilidad o máximo físico.

Una salida de reserva compensada sigue siendo la salida histórica de esa línea. La reserva conserva CONFIRMED; el nuevo IN se suma al libro sin retener unidades. Por eso la conciliación exige exactamente la salida original y reconoce además su compensación, en vez de eliminar o sustituir historia.

## Accesos y serialización

access/service.ts usa un guard transaccional PostgreSQL pg_advisory_xact_lock(12003,1) común a las instancias. Después relee al actor y al objetivo y comprueba los administradores activos antes de degradar o desactivar. El bloqueo se libera en COMMIT/ROLLBACK y lock_timeout evita espera indefinida. No depende de memoria del proceso.

Se bloquea el usuario objetivo FOR NO KEY UPDATE: conserva coordinación con autorizaciones FOR SHARE y permite que FK del actor con KEY SHARE no impida una revocación mientras una operación espera stock. Cambios, DELETE de sesiones del objetivo y nueva auditoría se confirman juntos. El nombre de acceso y los identificadores históricos no se editan.

requireCurrentActor consulta la sesión en una sentencia posterior al bloqueo de usuario: su instantánea ya incluye revocaciones confirmadas durante la espera. Login vuelve a comprobar usuario activo y el hash verificado bajo FOR SHARE antes de crear sesión; una contraseña antigua no recupera acceso después de un restablecimiento concurrente.

Las contraseñas nuevas mantienen scrypt N=131072, r=8, p=1, maxmem=256 MiB y sal aleatoria. Los comandos de acceso no guardan cuerpos con secretos ni huellas rápidas en operations. No hay reintento automático de esos formularios: tras respuesta incierta se consulta usuario/auditoría. El alta tiene username único, el PATCH sin cambios no añade efectos y el restablecimiento registra únicamente su acción.

React vacía el campo protegido antes de esperar respuesta. No guarda credenciales en estado persistente, intenciones ni almacenamiento. sessionRevoked lleva al acceso y una respuesta 401 autenticada notifica la misma transición.

## Conciliación y prueba de entrega 3

sql/reconcile.sql ejecuta balance y trazas dentro de una única transacción REPEATABLE READ READ ONLY. Preagrega libro y líneas activas de forma independiente, y comprueba salidas por línea, terminales y metadatos, inversión del original, duplicados y cadenas de compensación. API y CLI usan el mismo lector; la API ofrece resumen sin secretos y el CLI falla ante discrepancias.

La integración utiliza fixtures propios, observa esperas nativas y ejecuta la carrera del último administrador entre dos instancias. Los triggers de fallo y discrepancias se retiran o revierten en finally. Se conserva evidencia de resultados corregidos sin presentar los ensayos fallidos como aceptación.

Los tres recorridos de React se ejecutaron con Windows UI Automation, ratón Win32 y entrada de teclado nativa en la pestaña P12 existente. El puente Playwright quedó limitado; no se atribuyen a él los resultados ni se emplean eventos DOM. SQL independiente corroboró saldos, trazas y revocación.

La instalación limpia de la versión actual y aceptación global quedan para entrega 4. Los recibos de entrega 1 y 2 no se alteran. Cada huella nueva identifica ruta y bytes; las huellas normalizadas de texto sustituyen únicamente CRLF por LF para poder compararlas con Git.
