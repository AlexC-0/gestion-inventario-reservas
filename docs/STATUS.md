# Estado de inventario y reservas

## Preparación del alojamiento gratuito · 20 de diciembre de 2026

El perfil de alojamiento añade un servicio Render Free y usa dos bases de visitantes en Neon Free. La [guía de alojamiento](HOSTING.md) especifica los planes, secretos, preparación y publicación manual. La configuración de Windows y Docker Compose conserva sus destinos locales.

| Comprobación ejecutada | Resultado |
| --- | --- |
| Windows · `npm run verify` | 55 pruebas unitarias, tipos, lint, compilación y revisión correctos |
| Linux · `docker compose --env-file containers/trial.env --profile test run --rm --no-deps tests` | 55 unitarias y 11 casos de visitantes. Pasó la regresión ordinaria con los tres roles en un PostgreSQL efímero |
| Linux · `node containers/persistence.mjs` | Dos sesiones y su reserva conservaron actividad y respuesta idempotente tras reinicio, interrupción forzada y recreación con el mismo volumen. Seis productos y cero diferencias por plaza |
| Linux · Perfil alojado sin red en la imagen final | La web y la sonda respondieron en el puerto asignado. Un origen ajeno recibió 403 y la operación sin PostgreSQL devolvió 503 |
| Linux · PostgreSQL 18 efímero con TLS | Cadena y nombre verificados. Certificado no confiable y nombre incorrecto rechazados. El rol administrativo sin superusuario creó las dos bases. Se verificaron la preparación repetible, la cookie Secure y el rechazo de escritura fuera del esquema autorizado |
| Linux · Identidad y suspensión simuladas | Se rechazó el endpoint ajeno con un parámetro de inicio de PostgreSQL que representa al de Neon en la prueba local. La sonda no consultó la base. El reintento tras un 503 recuperó la misma reserva y la admisión restauró solo la plaza caducada |
| Revisión de configuración | El YAML contiene un único servicio web Docker Free, despliegue manual y credencial de ejecución. El generador produjo secretos distintos y conservó el perfil tras una segunda invocación |
| Revisión del árbol | `npm run review` y `git diff --check` correctos. Las migraciones ordinarias, los recibos históricos, la matriz y el cierre conservan su contenido |

El primer ensayo de recuperación compartía el contador de admisión con casos anteriores y recibió 429. Se utilizó una instancia de prueba propia para comprobar la recuperación con el límite de solicitudes activo.

### Pendiente en servicios reales

Quedan pendientes la preparación con el rol administrado de Neon, la validación del identificador de su endpoint y de la conexión TLS al proveedor, y la publicación manual en Render. También deben medirse la reanudación tras inactividad y la respuesta desde el origen público. El resultado actual corresponde a entornos locales. La comprobación de planes se basa en la documentación vigente enlazada en la guía.

## Demostración en contenedores Linux · 19 de diciembre de 2026

La [guía de contenedores](CONTAINERS.md) documenta la construcción y operación. Se comprobó Docker 29.10.1 y Compose 5.8.1 con un motor Linux x86_64. La demostración se construyó sin caché con Node 24.13.0 y npm 11.6.2 sobre el archivo de bloqueo. PostgreSQL 18.7 inició un volumen nuevo. La preparación finalizó correctamente antes de que Fastify publicara la aplicación en 3200.

| Comprobación ejecutada | Resultado |
| --- | --- |
| Windows · `npm run verify` | 48 pruebas unitarias, compilación y revisión correctas. La demostración previa en 3100 respondió con HTTP 200 |
| Linux · `npm run verify` | 48 pruebas unitarias, compilación y revisión correctas. La imagen de ejecución se compiló en modo optimizado |
| Linux · `npm run test:demo` | 9 escenarios correctos con PostgreSQL 18.7. Dos visitas aisladas y una tercera rechazada. Origen, CSRF, permisos, límites, caducidad y restauración comprobados. El marcador ajeno se rechaza en la verificación de conexión y en la comprobación SQL |
| Linux · `npm run test:integration -- tests/integration/ordinary.test.ts` | Una regresión correcta en un clúster efímero. Tres migraciones, tres roles, permisos, salida y conciliación |
| Linux · Operaciones de visitantes | Saldos 10/0/10, 10/3/7 y 7/0/7. La cancelación repuso 10/0/10. Cantidad excesiva y multilínea inválida rechazadas. Las reservas concurrentes de siete devolvieron 201 y 409. Confirmación repetida sin segunda salida |
| Linux · `node containers/persistence.mjs` | El aprovisionamiento rechazó una identidad ajena mientras había actividad. Dos sesiones y una reserva conservaron identidad, cantidades y respuesta idempotente al repetir la preparación, reiniciar la web, interrumpirla y recrear los contenedores con el mismo volumen. Restauración aislada y conciliación final correctas |
| Linux · Imagen e instalación | Web como usuario `node`, puerto publicado en 127.0.0.1. PostgreSQL en red interna sin puerto publicado. Se buscaron los secretos locales en diez capas de la imagen, metadatos y registros. Coincidieron 25 archivos compilados con Windows usando LF |
| Linux · Conciliación de ambas instalaciones | Seis productos y cero diferencias por plaza en la demostración y en pruebas |

Una lectura de `docker stats --no-stream` durante las sondas registró 59,83 MiB y 19,10 % de CPU para la web y 71,61 MiB y 4,15 % de CPU para PostgreSQL. Son valores puntuales. La imagen web ocupó 363 323 346 bytes según `docker image inspect`. El manifiesto local `.local/containers/web.sha256` registra el SHA-256 de los bytes de cada uno de los 25 artefactos de ejecución, con rutas relativas. El propio manifiesto UTF-8 sin BOM, con LF y salto final, dio `e43477865c0b7025c70fecf4e07a29766bd5555d1dd762a4c33045ad99890897`.

### Ensayos y comprobaciones pendientes

El primer servicio de pruebas compiló con el entorno de pruebas heredado. Se retiró esa variable del entorno de la batería para aplicar el modo optimizado de Vite. La batería final completó la compilación optimizada y obtuvo los resultados recogidos en la tabla. La primera consulta directa del directorio de datos solicitó autenticación. La consulta autenticada con el secreto montado confirmó la ruta de PostgreSQL 18.

Quedan pendientes las verificaciones en el futuro servidor, TLS real, proxy, límites bajo carga pública y restauración de respaldo. Se conserva el alcance de la matriz y del cierre técnico originales.

## Demostración de visitantes · 19 de diciembre de 2026

El acceso temporal funciona en un proceso local independiente. Las dos plazas cuentan con catálogo, reservas, movimientos y sesión propios. La [guía de demostración](DEMONSTRATION.md) recoge los comandos, pruebas, resultados y límites de esta ampliación. La matriz y los recibos de cierre corresponden a la V1.

## Estado histórico del 10 de diciembre de 2026

La V1 conserva el cierre técnico del **7 de diciembre de 2026** vinculado a **a0d3002e8008fcff9db438e333f463586e932b3d** y la [matriz A1–A9](ACCEPTANCE.md). Ese cierre acredita el alcance funcional local y sus límites; no acredita despliegue público. Las ampliaciones requieren una decisión independiente.

## Repositorio y revisión anterior

La revisión editorial anterior partió de 4ea7cc6953ce0cf7b756f0492376a329f1150a7a, con el árbol limpio, y preparó cambios locales sin operaciones de publicación. Esa preparación quedó incorporada a 045cef5501e3cd680e0371ea77a6295dc678c0e3, que fue la base de la corrección de identidad posterior.

La corrección de identidad anterior partió de 045cef5501e3cd680e0371ea77a6295dc678c0e3 y preparó cambios locales que quedaron incorporados a b5ae07efd6d0acfdf781e240f9ae56ed790fa554. La nota de preparación local de aquel registro describe ese momento pasado.

Al iniciar esa corrección se comprobaron la carpeta gestion-inventario-reservas, rama main, remoto de inventario y HEAD b5ae07efd6d0acfdf781e240f9ae56ed790fa554, sin cambios pendientes. La comprobación de referencias locales correspondía a esa fecha.

Los textos públicos usan Inventario y reservas en acceso, marca, barra lateral, pie, pestaña, sonda y arranque. El catálogo nuevo usa SKU de almacén; el seed reconoce los SKU antiguos y conserva sus claves iniciales, productos y actividad. Se mantienen esquema, roles, marcador persistido, cookie y espacios de intenciones. Las guías narrativas tienen nombres funcionales y los recibos originales conservan sus bytes.

## Atomicidad del alta inicial y correspondencia del recibo

Cada producto nuevo de demostración se crea junto con su stock, auditoría, primera entrada y respuesta idempotente en una sola transacción y con un único cliente. La creación ordinaria y la carga inicial comparten la inserción del producto; los movimientos ordinarios y la entrada inicial comparten autorización, clave, bloqueo de existencias, validación, libro y recibo. Se conservan las firmas y respuestas de la API. La atomicidad es por producto: un producto anterior completado no se revierte si falla el siguiente.

Antes de escribir en el catálogo, la carga comprueba también que la clave inicial coincide con el SKU del producto identificado por el movimiento y el recibo. Una clave del alias histórico vinculada al ID del producto funcional se rechaza, aunque el movimiento, la huella y la respuesta sean coherentes con ese ID. Se mantiene el rechazo de productos manuales sin recibo y la compatibilidad con las dos coexistencias legítimas.

| Escenario actual | Cuadernos | Cajas | Productos / stock / auditorías | Movimientos / operaciones |
| --- | --- | --- | --- | --- |
| Fallo controlado al insertar la primera entrada de caja | 20 | Alta de caja revertida | 1 / 1 / 1 | 1 / 1 |
| Siguiente intento | 20 | 10 | 2 / 2 / 2 | 2 / 2 |
| Repetición posterior | 20 | 10 | 2 / 2 / 2 | 2 / 2, sin cambios |
| Clave inicial incompatible con el SKU, con ambas cajas presentes | No se crea el cuaderno pendiente | Caja funcional 10 y manual histórica 0, sin cambios | 2 / 2 / 2, sin cambios | 1 / 1, sin cambios |

La regresión de atomicidad usa PostgreSQL real y un trigger exclusivo del esquema de pruebas. Antes de provocar el fallo, comprueba que ya existen producto, stock, auditoría y operación todavía sin respuesta. El fallo ocurre antes de insertar el movimiento. El trigger y su función se retiran en finally. Se cotejan todas las tablas tras el reintento y la repetición. El caso de clave incompatible compara hashes de todas las tablas antes/después; las dos coexistencias legítimas conservan sus IDs, nombres, activación, saldos 10/0 y dos movimientos y operaciones.

El detector editorial reconoce la marca privada específica, sus variantes de mayúsculas y separadores en contenido y nombres, y conserva las referencias numeradas de coordinación ya cubiertas. Permite «Itinerario de reparto del almacén». Las pruebas crean archivos sin seguimiento en la raíz, scripts, pruebas y evidencias y ejecutan el comando real npm run review. Los nombres de las pruebas y las salidas normales usan términos funcionales. Las excepciones de esquema se limitan ahora a archivos concretos, sin reglas generales por carpeta.

| Verificación actual | Comando o método | Resultado |
| --- | --- | --- |
| Dependencias | npm ci | 248 paquetes instalados; auditoría de 251, cero vulnerabilidades |
| Identidad previa | node --env-file=.env --import tsx .local/seed-atomic/inspect.ts | p12_test, finalidad test y rol mínimo; OID 16391 distinto de desarrollo e instalación; cero sesiones ajenas |
| Tipos, lint, unitarias y builds | npm run verify | Correcto: 36 unitarias, incluidas 20 del detector; tipos, lint, builds API/React y revisión correctos |
| Integración PostgreSQL | npm run test:integration | 67 pruebas correctas: las 65 anteriores y dos regresiones nuevas; diez escenarios del seed en total |
| Recibos históricos y A1–A9 | node .local/seed-atomic/check-evidence.mjs | Cuatro SHA-256 y bytes idénticos a HEAD; archivo de aceptación intacto, incluidas sus nueve filas |
| Conservación de instalaciones | node --env-file=.env --import tsx .local/seed-atomic/inspect.ts --after | Desarrollo e instalación previa con mismos OID y hashes de todas sus tablas |
| Formato | git diff --check | Correcto |
| Interfaz | Identificación de la ventana autorizada | Sin ventana con los anclajes autorizados; acceso y vista con sesión pendientes |

Los ensayos iniciales reprodujeron dos fallos del seed y once fallos de los nuevos controles editoriales. Permanecen separados en .local/seed-atomic, junto con el estado de la caja huérfana anterior a la corrección. Los fixtures fallidos se conservaron; no se modificó su libro para obtener el resultado correcto. Las pruebas finales usan esquemas nuevos aislados dentro de p12_test y los roles y restricciones reales. No se repiten la instalación HTTP ni la demostración general por estos cambios.

## Corrección de identidad registrada en la base anterior

El seed ya no elige un producto por prioridad de SKU ni por su nombre editable. Busca las claves iniciales de ambos alias para el actor vigente y comprueba la operación persistida, su huella, respuesta y movimiento original: producto, actor, dirección, cantidad, motivo y origen. Reutiliza el ID y la clave acreditados. Si faltan pruebas con productos existentes, hay varias entradas candidatas o la clave pertenece a otro producto, rechaza la carga antes de registrar movimientos. Primero resuelve todo el catálogo. Las bases nuevas conservan la inicialización con SKU funcionales.

Las regresiones usan esquemas nuevos independientes dentro de p12_test. Aplican las migraciones existentes en su espacio de nombres y usan los servicios ordinarios con clientes y roles PostgreSQL reales. El adaptador solo cambia el identificador de esquema en SQL; no modifica parámetros ni simula respuestas. No se cambia el esquema operativo, no se vacían bases y no se modifica el libro para preparar datos. Los esquemas y el ensayo fallido inicial se conservan para inspección.

| Caso de coexistencia | Producto con entrada inicial | Producto manual | Movimientos antes/después | Operaciones antes/después |
| --- | --- | --- | --- | --- |
| Instalación funcional y alta manual histórica | Caja funcional: 10 → 10 | Caja con alias histórico: 0 → 0 | 2 → 2 | 2 → 2 |
| Instalación histórica y alta manual funcional | Caja con alias histórico: 10 → 10 | Caja funcional: 0 → 0, inactiva conservada | 2 → 2 | 2 → 2 |

Los recuentos incluyen también la entrada del cuaderno: una sola entrada pertenece a cada caja sembrada y ninguna al producto manual. Se conservan ambos IDs, nombres, activación y hashes de todas las tablas antes/después de repetir. Los hashes de tabla usan SHA-256 del JSON de filas ordenadas por su representación JSONB; no sustituyen huellas de archivos. La primera regresión reprodujo el defecto anterior: el producto manual pasó de cero a diez y los movimientos y operaciones de dos a tres. El resultado fallido se guardó separado; no se corrigieron esos datos para obtener el ensayo final.

| Verificación anterior | Comando o método | Resultado registrado en b5ae07e |
| --- | --- | --- |
| Dependencias | npm ci | 248 paquetes instalados; auditoría de 251, cero vulnerabilidades |
| Identidad previa | node --env-file=.env --import tsx .local/seed-validation/inspect.ts | p12_test, finalidad test, rol mínimo; OID 16391 distinto de desarrollo e instalación y cero sesiones ajenas |
| Tipos, lint, reglas y builds | npm run verify | Correcto: 26 unitarias, incluidas las 16 anteriores y 10 pruebas versionadas del detector; tipos, lint, API/React y revisión correctos |
| Integración PostgreSQL | npm run test:integration | 65 correctas: las 58 anteriores y siete regresiones adicionales del seed; ocho escenarios del seed en total |
| Conservación | node --env-file=.env --import tsx .local/seed-validation/inspect.ts --after | Desarrollo e instalación previa con mismos OID y hashes de todas sus tablas |
| Recibos y aceptación | node .local/seed-validation/check-evidence.mjs | Los cuatro recibos idénticos por bytes a HEAD y a sus SHA-256 esperados; archivo de aceptación intacto, incluidas nueve filas A1–A9 |
| Formato | git diff --check | Correcto |
| Interfaz | Identificación de la ventana autorizada | Sin ventana con los anclajes autorizados; acceso y vista con sesión pendientes |

Las pruebas editoriales versionadas crean archivos nuevos y cubren referencias numeradas de planificación, marcas en minúsculas, nombres de archivo y evidencias nuevas. Los controles positivos comprueban nombres funcionales, créditos, referencias técnicas, identificadores persistidos y anclajes en sus consumidores concretos. Los cuatro recibos solo se exceptúan si coinciden sus bytes exactos. No hay exclusiones por carpeta.

Los resultados de esa corrección se guardaron en .local/seed-validation y .local/evidence/seed. La instalación nueva y la repetición histórica se ejercitaron en los esquemas aislados; no se repitieron la instalación HTTP ni la demostración completa. El esquema, los roles, las sesiones, las intenciones, la autorización, CSRF, la idempotencia y las reglas de inventario se conservaron.

## Verificaciones de la revisión anterior

| Verificación | Comando o método | Resultado registrado entonces |
| --- | --- | --- |
| Dependencias | npm ci --no-fund | 248 paquetes instalados; auditoría de 251, cero vulnerabilidades |
| Identidad y aislamiento | node --env-file=.env --import tsx .local/editorial/inspect.ts | p12_test, finalidad test, rol p12_runtime; OID distinto de desarrollo e instalación; cero sesiones ajenas |
| Tipos, lint, reglas, builds y revisión | npm run verify | Correcto: tipos, lint, 16 unitarias, compilaciones API/React y revisión automatizada |
| Integración real | npm run test:integration | 58 pruebas correctas: las 56 anteriores y dos nuevas para sonda pública y repetición del seed |
| Instalación nueva y repetición | npm run test:install | Correcta: copia de 102 archivos, npm ci, build de producción, tres migraciones, proceso propio en 3001, título/sonda y recursos servidos, replay y reinicio |
| Catálogo nuevo | npm run test:install | Dos SKU de almacén; personalización de nombre y salida registrada conservadas al repetir el seed; hashes de todas las tablas idénticos antes/después |
| Compatibilidad del catálogo previo | npm run test:integration, seed.test.ts | Repetición sobre los dos SKU antiguos: mismos productos, libro, claves, credenciales y saldos; ninguna segunda entrada inicial |
| Enlaces y detector editorial | node .local/editorial/check-editorial.mjs | Siete casos del detector, incluidos archivos nuevos y la carpeta de evidencias; 47 enlaces locales en 12 Markdown, cero rotos |
| Diferencias de Git | git diff --check | Correcto, sin errores de espacios |
| Conciliación de desarrollo | npm run db:reconcile | 13 productos, cero diferencias |
| Conservación y conciliación de integración | node --env-file=.env --import tsx .local/editorial/check-current.ts | Desarrollo e instalación archivada con mismos OID/hashes de todas las tablas; 1067 productos de pruebas conciliados, cero diferencias y cero triggers de fallo restantes; nueve filas A1–A9 intactas |
| Interfaz en acceso y con sesión | Identificación de la ventana autorizada | Sin ventana que reúna los anclajes autorizados |

El primer intento de conexión PostgreSQL encontró ECONNREFUSED en 127.0.0.1:55432. El arranque restringido de npm run db:up falló al crear el token de Windows, código 87. El arranque autorizado del mismo proceso portable funcionó; después se verificaron identidad, privilegios y separación antes de las pruebas. No se instalaron servicios globales.

La primera ejecución de verify pasó tipos, lint, unitarias y builds, pero la revisión editorial rechazó referencias antiguas en este estado; se corrigieron. Los casos negativos encontraron una variante plural omitida por el detector, ya cubierta. git diff --check señaló un espacio final del controlador, retirado antes del resultado correcto. Estos ensayos corregidos se distinguen de la validación final.

La instalación histórica poblada no se reutilizó como vacía. Se ejecutó npm run db:clean:archive -- --archive=p12_clean_archive_20261210170000: respaldo con SHA-256 y catálogo legible, propietario verificado, ausencia de otras sesiones y conservación íntegra del OID 18233 y de todas las tablas. La nueva p12_clean conserva el ensayo actual; los archivos históricos anteriores y sus recibos no se sustituyeron. Desarrollo mantiene OID 16390 y el contenido previo.

Confirmación multilínea, cancelación, compensación completa, permisos, CSRF, revocación, idempotencia por actor y contención se verificaron en las 58 pruebas. Confirmar genera una salida por línea y un terminal sin duplicación; cancelar libera R; compensar conserva el original y la reserva terminal. La sonda sigue ejecutando SELECT 1 y devuelve status=ok con project=Inventario y reservas. La señal de arranque comprobada fue «Inventario y reservas disponible en el puerto 3001»; el título servido, «Inventario y reservas».

Las verificaciones de esa revisión se guardaron separadas de las históricas en .local/editorial y .local/evidence/integration, unit, installation e interface. Una comprobación de título servido y bytes HTML no equivale a una comprobación visual en navegador.

La copia de instalación identificó por archivo los bytes exactos y su normalización exclusivamente CRLF→LF. Los ajustes documentales, del detector y del controlador posteriores a esa copia se verificaron en el árbol final de esa revisión; no se atribuyeron al inventario de la copia anterior. Los 24 artefactos API/React se cotejaron por bytes exactos entre ambas compilaciones, sin reutilizar huellas históricas.

## Verificación pendiente

Quedó pendiente la revisión visual del acceso y de la vista con sesión. Se verificaron el título, el arranque y el HTML servido por HTTP.

## Evidencias históricas conservadas

El [acta de cierre](CLOSURE.md) distingue 16 unitarias reproducidas, 56 pruebas PostgreSQL contrastadas, 99 fuentes y 24 artefactos del cierre. Los nuevos recuentos, compilaciones y huellas pertenecen al candidato actual y no se atribuyen a a0d3002. La referencia f6aeffe1bca503ac47a545eea0ff1bd7019111f1 identifica el comienzo de la validación final histórica.

Las guías de [inventario](evidencias/INVENTARIO.md), [reservas](evidencias/RESERVAS.md), [confirmación y accesos](evidencias/CONFIRMACION_Y_ACCESOS.md) e [instalación y aceptación](evidencias/INSTALACION_Y_ACEPTACION.md) mantienen resultados, métodos y límites anteriores. Los nombres de archivos incluidos en recibos y huellas históricas identifican esos commits, aunque las guías actuales tengan rutas funcionales. El generador histórico scripts/record-acceptance.mjs no se vuelve a ejecutar para esta revisión.

El [recibo original de aceptación](evidencias/entrega-4.json) conserva SHA-256 **3ed6e67e2005b27f708981db1061c6755f2e1f7a213bd63c1ecbd21f3489b86e**, calculado sobre sus bytes locales exactos, sin normalización. Los cuatro recibos permanecen intactos. Las fuentes nuevas se compilan con LF según .gitattributes; cada huella nueva identifica archivo y criterio de bytes. Una representación CRLF local no se confunde con los bytes LF de Git.

Los ensayos históricos fallidos corregidos, sus compensaciones y respaldos se conservan. La demostración final histórica utilizó V1-A-1796654538193 y V1-B-1796654538193, terminó A=10/0/10 y B=6/0/6 con cinco movimientos y la reserva original CONFIRMED. No se repite esa demostración para una revisión editorial.

## Límites

Validación local Windows con PostgreSQL 18.7 portable propio en 127.0.0.1:55432. La instalación nueva reutiliza ese servidor; un respaldo comprobado por hash y catálogo no acredita restauración ensayada. No se acredita TLS público, producción ni la conexión opcional de interfaz.
