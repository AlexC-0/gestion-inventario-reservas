# Decisiones técnicas de inventario y reservas

## Stack y aislamiento

Se conserva el stack declarado: React/TypeScript, Fastify, pg y migraciones SQL, con versiones exactas y un lockfile. SQL explícito permite controlar el cliente y el orden de bloqueos sin transacciones implícitas de otra capa. PostgreSQL real acredita restricciones y contención; SQLite o mocks no sustituyen esa prueba.

El PostgreSQL portable oficial del inventario evita modificar servicios globales. Desarrollo, integración y ensayo limpio usan bases propias verificadas, con propietario migrador separado del rol mínimo de ejecución. La instalación limpia reutiliza ese servidor; no acredita reinstalación del motor.

## Atomicidad, idempotencia y bloqueos

transaction obtiene un cliente pg para toda la operación. BEGIN READ COMMITTED, clave, stock, reserva, libro, evento, respuesta y COMMIT comparten ese cliente. Un fallo revierte todo. lock_timeout es tres segundos; deadlock/serialización admiten como máximo dos reintentos completos adicionales.

La transacción evita efectos parciales; la idempotencia evita repetir una intención exitosa. UNIQUE(actor_id,key) coordina reintentos concurrentes, y la huella incluye método, recurso y cuerpo canónico. Otra solicitud con la misma clave devuelve 409. Solo se confirma la respuesta exitosa; un trigger diferido impide claves incompletas.

El orden es clave, stock por UUID ascendente y cabecera de reserva. Leer F=10 sin bloquear permitiría aprobar dos salidas de 7; FOR UPDATE hace releer el saldo vigente. Un orden estable reduce ciclos de espera. Las pruebas mantienen bloqueos desde otra conexión y observan pg_stat_activity/pg_blocking_pids antes de liberarlos.

## Estados y correcciones

Reservar aumenta R; cancelar libera R sin entrada física. Confirmar q cambia F y R conjuntamente: (F-q)-(R-q)=F-R. Así D no se descuenta dos veces y el CHECK no falla por un estado intermedio.

La cabecera bloqueada impide que claves distintas consuman dos veces una reserva. Repetir el mismo terminal tiene éxito sin nuevos efectos; cruzar terminales devuelve 409. Una salida por línea tiene FK compuesta e índice único. No existe edición de cantidades ni reapertura.

Compensar conserva el original e inserta el delta opuesto completo. Exige producto activo, disponibilidad si resta y máximo físico si suma; no cambia R. La referencia única al original coordina competidores y la FK conserva producto/cantidad. La regla de signo y prohibición de cadenas se comprueba en servicio y conciliación.

Una salida de confirmación compensada sigue siendo la salida histórica de su línea. La reserva continúa CONFIRMED: el nuevo IN corrige F sin recrear retenciones. Editar o eliminar el original perdería esa explicación.

## Accesos

Las sesiones usan tokens opacos aleatorios, hash en PostgreSQL, cookie HttpOnly/SameSite, CSRF y origen. Las contraseñas mantienen scrypt N=131072, r=8, p=1, maxmem=256 MiB y sal aleatoria. No se guardan secretos ni huellas rápidas de contraseñas en operaciones, auditorías o almacenamiento de navegador.

Los cambios de rol, activación y contraseña revocan sesiones en la misma transacción que auditoría. El objetivo se bloquea FOR NO KEY UPDATE: coordina autorizaciones FOR SHARE y permite revocar mientras otro comando mantiene el KEY SHARE de una FK y espera stock.

Después de adquirir el bloqueo, requireCurrentActor consulta la sesión en otra sentencia para ver revocaciones confirmadas durante la espera. Login vuelve a comprobar usuario activo y el hash verificado antes de crear sesión. La prueba de cambio concurrente de contraseña impide recuperar acceso con la antigua.

pg_advisory_xact_lock(12003,1) serializa administración entre instancias; se relee el conjunto activo antes de quitar un administrador. No depende de mutex en memoria y la espera es acotada. Las pruebas con dos instancias y orden invertido conservan exactamente un administrador.

Los formularios de acceso no memorizan cuerpos secretos ni se reintentan automáticamente. Se vacía el control protegido antes de esperar; ante respuesta incierta se consulta usuario/auditoría. sessionRevoked o 401 conducen al acceso.

## Conciliación y presentación

sql/reconcile.sql ejecuta balance y trazas en una sola instantánea REPEATABLE READ READ ONLY. Preagrega libro y líneas ACTIVAS por separado, evitando multiplicación por JOIN. Comprueba saldos, límites, líneas confirmadas, terminales y compensaciones, sin corregir historia.

API y CLI usan el mismo lector; la aplicación ofrece resumen sin secretos y el comando falla ante diferencias. Las pruebas inducen discrepancias reversibles de saldo y evento. El rol de aplicación no puede editar libro, líneas, eventos o auditorías.

Las intenciones de inventario se conservan por actor y operación antes de enviar, sin sobrescribirse. Tras replay se consulta saldo actual porque la respuesta memorizada es histórica. El ensayo de red verificó conservación tras recarga y recuperación sin otra entrada.

## Instalación, bytes y límites

La copia de validación incluye el candidato completo, también archivos nuevos sin publicar, sin dependencias/builds/configuración/datos previos. npm ci instala lo fijado; el build usa modo producción. La base vacía aplica las tres migraciones y seed, y un proceso propio en 3001 prueba login, inventario/reserva, conciliación y reinicio.

Si p12_clean contiene un ensayo, se archiva explícitamente tras comprobar identidad, propietario, ausencia de otras sesiones y respaldo. El archivo conserva OID/contenido; el dump se verifica por catálogo/hash, sin atribuir una restauración no ensayada. No se borra un ensayo anterior.

La comparación de respuestas HTTP usa valores profundos: JSONB puede ordenar propiedades sin cambiar su significado. El arranque frío tiene un plazo acotado de 30 segundos y verifica la señal del proceso propio, no solo un HTTP de otro servidor.

.gitattributes fija LF. Normalizar únicamente CRLF→LF antes de compilar evita diferencias de bytes en el literal SQL del servicio de reservas; conserva BOM, espacios, Unicode y CR aislado. Los 24 artefactos coinciden exactamente entre build local LF y limpio. Los recibos históricos conservan su propio criterio.

La comprobación histórica de interfaz utilizó entrada nativa con ventana, pestaña, URL y foco verificados. El control de rol y dirección precedió a cada envío.

Los resultados concretos están en [ACCEPTANCE](ACCEPTANCE.md) y [STATUS](STATUS.md). TLS público y conexión opcional de interfaz no son requisitos de esta V1 local y no se ejecutaron. La preparación técnica no equivale a commit, publicación o despliegue.

## Aislamiento de visitantes

La demostración tiene dos bases de datos preasignadas. El esquema, las claves externas, los servicios y la conciliación existentes pueden utilizarse sin agregar un identificador de visitante a cada tabla ni reescribir las consultas en tiempo de ejecución. El límite fijo acota las conexiones y la capacidad del servidor. El coste es aplicar el mismo esquema a cada plaza.

La cookie opaca permite localizar una sesión. El servidor vuelve a verificarla dentro de la transacción que lee o modifica los datos. El bloqueo compartido de la visita admite operaciones concurrentes, y el exclusivo serializa asignación, reinicio y liberación entre procesos. La [guía de demostración](DEMONSTRATION.md) describe permisos, restauración y límites.

## Contenedores de la demostración

Compose instala PostgreSQL 18 en un volumen propio por entorno y publica únicamente Fastify en el enlace local. Fastify conserva un mismo origen para API y web. La imagen multietapa copia los artefactos compilados y las dependencias de ejecución. La tarea de preparación concentra la creación de recursos, la verificación de integridad de las migraciones y la carga repetible.

El clúster establece su marcador durante la inicialización del volumen. En Compose, las verificaciones de conexión y la restauración comprueban PostgreSQL 18, direcciones privadas, puerto, finalidad y marcador. El aprovisionamiento añade la comprobación de directorio. El contrato de Windows conserva su conexión y sus comprobaciones originales. La revisión de ambas bases precede a la creación de recursos si ya existen destinos de la instalación.

El proyecto de pruebas utiliza su propio volumen y un clúster efímero adicional para la regresión ordinaria. La configuración de alojamiento exige un origen HTTPS con cookie Secure y un proxy en el equipo que pueda conectar al puerto local. La [guía de contenedores](CONTAINERS.md) recoge los comandos y requisitos operativos.

## Alojamiento gratuito de la demostración

Render Free ejecuta una instancia Docker y Neon Free conserva las dos bases de visitantes. La preparación de la base se ejecuta desde el equipo local con credenciales específicas porque el plan web gratuito carece de comando previo al despliegue. Los roles de aplicación se crean por SQL sin membresía administrativa.

Las conexiones directas usan verificación TLS y comprueban en el servidor el endpoint administrado antes de prestar un cliente. La instalación, la finalidad, el propietario, el OID y los permisos siguen vinculados a cada base. La restauración aplica el mismo predicado de identidad. El componente web puede arrancar con la base suspendida.

En alojamiento, la sonda de proceso carece de consultas PostgreSQL. La disponibilidad de las bases se verifica bajo demanda y la admisión reutiliza una plaza caducada de forma transaccional. La configuración de [alojamiento gratuito](HOSTING.md) es independiente de los dos perfiles locales.
