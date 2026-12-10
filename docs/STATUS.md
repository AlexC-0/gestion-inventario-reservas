# Estado de inventario y reservas

Fecha de corrección y verificación: 10 de diciembre de 2026, Europe/Madrid.

La V1 conserva el cierre técnico del **7 de diciembre de 2026** vinculado a **a0d3002e8008fcff9db438e333f463586e932b3d** y la [matriz A1–A9](ACCEPTANCE.md). Ese cierre acredita el alcance funcional local y sus límites; no acredita despliegue público. Las ampliaciones requieren una decisión independiente.

## Repositorio y revisión anterior

La revisión editorial anterior partió de 4ea7cc6953ce0cf7b756f0492376a329f1150a7a, con el árbol limpio, y preparó cambios locales sin operaciones de publicación. Esa preparación quedó incorporada a la base publicada indicada para esta corrección: 045cef5501e3cd680e0371ea77a6295dc678c0e3.

Al iniciar esta corrección se comprobaron la carpeta gestion-inventario-reservas, rama main, origin https://github.com/AlexC-0/gestion-inventario-reservas.git y HEAD 045cef5501e3cd680e0371ea77a6295dc678c0e3, sin cambios pendientes. La corrección actual permanece local, sin staging, commit ni push. La comprobación de referencias locales no acredita cambios posteriores del remoto.

Los textos públicos usan Inventario y reservas en acceso, marca, barra lateral, pie, pestaña, sonda y arranque. El catálogo nuevo usa SKU de almacén; el seed reconoce los SKU antiguos y conserva sus claves iniciales, productos y actividad. Se mantienen esquema, roles, marcador persistido, cookie y espacios de intenciones. Las guías narrativas tienen nombres funcionales y los recibos originales conservan sus bytes.

## Corrección de la identidad del catálogo

El seed ya no elige un producto por prioridad de SKU ni por su nombre editable. Busca las claves iniciales de ambos alias para el actor vigente y comprueba la operación persistida, su huella, respuesta y movimiento original: producto, actor, dirección, cantidad, motivo y origen. Reutiliza el ID y la clave acreditados. Si faltan pruebas con productos existentes, hay varias entradas candidatas o la clave pertenece a otro producto, rechaza la carga antes de registrar movimientos. Primero resuelve todo el catálogo. Las bases nuevas conservan la inicialización con SKU funcionales.

Las regresiones usan esquemas nuevos independientes dentro de p12_test. Aplican las migraciones existentes en su espacio de nombres y usan los servicios ordinarios con clientes y roles PostgreSQL reales. El adaptador solo cambia el identificador de esquema en SQL; no modifica parámetros ni simula respuestas. No se cambia el esquema operativo, no se vacían bases y no se modifica el libro para preparar datos. Los esquemas y el ensayo fallido inicial se conservan para inspección.

| Caso de coexistencia | Producto con entrada inicial | Producto manual | Movimientos antes/después | Operaciones antes/después |
| --- | --- | --- | --- | --- |
| Instalación funcional y alta manual histórica | Caja funcional: 10 → 10 | Caja con alias histórico: 0 → 0 | 2 → 2 | 2 → 2 |
| Instalación histórica y alta manual funcional | Caja con alias histórico: 10 → 10 | Caja funcional: 0 → 0, inactiva conservada | 2 → 2 | 2 → 2 |

Los recuentos incluyen también la entrada del cuaderno: una sola entrada pertenece a cada caja sembrada y ninguna al producto manual. Se conservan ambos IDs, nombres, activación y hashes de todas las tablas antes/después de repetir. Los hashes de tabla usan SHA-256 del JSON de filas ordenadas por su representación JSONB; no sustituyen huellas de archivos. La primera regresión reprodujo el defecto anterior: el producto manual pasó de cero a diez y los movimientos y operaciones de dos a tres. El resultado fallido se guardó separado; no se corrigieron esos datos para obtener el ensayo final.

| Verificación actual | Comando o método | Resultado |
| --- | --- | --- |
| Dependencias | npm ci | 248 paquetes instalados; auditoría de 251, cero vulnerabilidades |
| Identidad previa | node --env-file=.env --import tsx .local/seed-validation/inspect.ts | p12_test, finalidad test, rol mínimo; OID 16391 distinto de desarrollo e instalación y cero sesiones ajenas |
| Tipos, lint, reglas y builds | npm run verify | Correcto: 26 unitarias, incluidas las 16 anteriores y 10 pruebas versionadas del detector; tipos, lint, API/React y revisión correctos |
| Integración PostgreSQL | npm run test:integration | 65 correctas: las 58 anteriores y siete regresiones adicionales del seed; ocho escenarios del seed en total |
| Conservación | node --env-file=.env --import tsx .local/seed-validation/inspect.ts --after | Desarrollo e instalación previa con mismos OID y hashes de todas sus tablas |
| Recibos y aceptación | node .local/seed-validation/check-evidence.mjs | Los cuatro recibos idénticos por bytes a HEAD y a sus SHA-256 esperados; archivo de aceptación intacto, incluidas nueve filas A1–A9 |
| Formato | git diff --check | Correcto |
| Interfaz | scripts/browser-native.ps1 -Action List | Sin ventana con los anclajes autorizados; acceso y vista con sesión pendientes, sin llamadas Playwright |

Las pruebas editoriales versionadas crean archivos nuevos y cubren referencias numeradas de planificación, marcas en minúsculas, nombres de archivo y evidencias nuevas. Los controles positivos comprueban nombres funcionales, créditos, referencias técnicas, identificadores persistidos y anclajes en sus consumidores concretos. Los cuatro recibos solo se exceptúan si coinciden sus bytes exactos. No hay exclusiones por carpeta.

Los resultados actuales están separados en .local/seed-validation y .local/evidence/seed. La instalación nueva y la repetición histórica se vuelven a ejercitar en los esquemas aislados; no se repite la instalación HTTP ni la demostración completa, ya acreditadas, por esta corrección del seed y del detector. El esquema, los roles, las sesiones, las intenciones, la autorización, CSRF, la idempotencia y las reglas de inventario se conservan.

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
| Interfaz en acceso y con sesión | Windows UI Automation, scripts/browser-native.ps1 -Action List | Sin ventana que reúna los anclajes autorizados; no se ejecutaron acciones ni llamadas Playwright |

El primer intento de conexión PostgreSQL encontró ECONNREFUSED en 127.0.0.1:55432. El arranque restringido de npm run db:up falló al crear el token de Windows, código 87. El arranque autorizado del mismo proceso portable funcionó; después se verificaron identidad, privilegios y separación antes de las pruebas. No se instalaron servicios globales.

La primera ejecución de verify pasó tipos, lint, unitarias y builds, pero la revisión editorial rechazó referencias antiguas en este estado; se corrigieron. Los casos negativos encontraron una variante plural omitida por el detector, ya cubierta. git diff --check señaló un espacio final del controlador, retirado antes del resultado correcto. Estos ensayos corregidos se distinguen de la validación final.

La instalación histórica poblada no se reutilizó como vacía. Se ejecutó npm run db:clean:archive -- --archive=p12_clean_archive_20261210170000: respaldo con SHA-256 y catálogo legible, propietario verificado, ausencia de otras sesiones y conservación íntegra del OID 18233 y de todas las tablas. La nueva p12_clean conserva el ensayo actual; los archivos históricos anteriores y sus recibos no se sustituyeron. Desarrollo mantiene OID 16390 y el contenido previo.

Confirmación multilínea, cancelación, compensación completa, permisos, CSRF, revocación, idempotencia por actor y contención se verificaron en las 58 pruebas. Confirmar genera una salida por línea y un terminal sin duplicación; cancelar libera R; compensar conserva el original y la reserva terminal. La sonda sigue ejecutando SELECT 1 y devuelve status=ok con project=Inventario y reservas. La señal de arranque comprobada fue «Inventario y reservas disponible en el puerto 3001»; el título servido, «Inventario y reservas».

Las verificaciones de esa revisión se guardaron separadas de las históricas en .local/editorial y .local/evidence/integration, unit, installation e interface. Una comprobación de título servido y bytes HTML no equivale a una comprobación visual en navegador. No se acredita el vínculo del puente por enfocar Chrome.

La copia de instalación identificó por archivo los bytes exactos y su normalización exclusivamente CRLF→LF. Los ajustes documentales, del detector y del controlador posteriores a esa copia se verificaron en el árbol final de esa revisión; no se atribuyeron al inventario de la copia anterior. Los 24 artefactos API/React se cotejaron por bytes exactos entre ambas compilaciones, sin reutilizar huellas históricas.

## Verificación pendiente

Revisar visualmente el acceso y una vista con sesión en la ventana autorizada. El listado nativo no encontró una ventana con los anclajes requeridos. No se crearon pestañas, no se automatizaron ventanas ajenas y no se emitieron llamadas Playwright, incluida la lista de pestañas. El título, el arranque y el HTML se comprobaron mediante el proceso HTTP propio, sin atribuirles validación visual.

## Evidencias históricas conservadas

El [acta de cierre](CLOSURE.md) distingue 16 unitarias reproducidas, 56 pruebas PostgreSQL contrastadas, 99 fuentes y 24 artefactos del cierre. Los nuevos recuentos, compilaciones y huellas pertenecen al candidato actual y no se atribuyen a a0d3002. La referencia f6aeffe1bca503ac47a545eea0ff1bd7019111f1 identifica el comienzo de la validación final histórica.

Las guías de [inventario](evidencias/INVENTARIO.md), [reservas](evidencias/RESERVAS.md), [confirmación y accesos](evidencias/CONFIRMACION_Y_ACCESOS.md) e [instalación y aceptación](evidencias/INSTALACION_Y_ACEPTACION.md) mantienen resultados, métodos y límites anteriores. Los nombres de archivos incluidos en recibos y huellas históricas identifican esos commits, aunque las guías actuales tengan rutas funcionales. El generador histórico scripts/record-acceptance.mjs no se vuelve a ejecutar para esta revisión.

El [recibo original de aceptación](evidencias/entrega-4.json) conserva SHA-256 **3ed6e67e2005b27f708981db1061c6755f2e1f7a213bd63c1ecbd21f3489b86e**, calculado sobre sus bytes locales exactos, sin normalización. Los cuatro recibos permanecen intactos. Las fuentes nuevas se compilan con LF según .gitattributes; cada huella nueva identifica archivo y criterio de bytes. Una representación CRLF local no se confunde con los bytes LF de Git.

Los ensayos históricos fallidos corregidos, sus compensaciones y respaldos se conservan. La demostración final histórica utilizó V1-A-1796654538193 y V1-B-1796654538193, terminó A=10/0/10 y B=6/0/6 con cinco movimientos y la reserva original CONFIRMED. No se repite esa demostración para una revisión editorial.

## Límites

Validación local Windows con PostgreSQL 18.7 portable propio en 127.0.0.1:55432. La instalación nueva reutiliza ese servidor; un respaldo comprobado por hash y catálogo no acredita restauración ensayada. No se acredita TLS público, producción ni el adaptador CDP opcional. La ubicación personal y las afirmaciones antiguas sobre una pestaña abierta o cambios aún sin publicar se sustituyen por el estado comprobado de esta revisión.
