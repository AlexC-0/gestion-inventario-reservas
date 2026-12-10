# Estado de inventario y reservas

Fecha de revisión editorial: 10 de diciembre de 2026, Europe/Madrid.

La V1 conserva el cierre técnico del **7 de diciembre de 2026** vinculado a **a0d3002e8008fcff9db438e333f463586e932b3d** y la [matriz A1–A9](ACCEPTANCE.md). Ese cierre acredita el alcance funcional local y sus límites; no acredita despliegue público. Las ampliaciones requieren una decisión independiente.

## Repositorio y revisión actual

Raíz: carpeta gestion-inventario-reservas del repositorio AlexC-0/gestion-inventario-reservas. Rama main. Remoto origin: https://github.com/AlexC-0/gestion-inventario-reservas.git. HEAD comprobado al iniciar la revisión: 4ea7cc6953ce0cf7b756f0492376a329f1150a7a, coincidente con la base publicada indicada. El árbol de trabajo estaba limpio. Esta revisión prepara cambios locales; no ejecuta staging, commit, push ni publicación. El cotejo local no comprueba cambios posteriores del remoto.

Los textos públicos usan Inventario y reservas en acceso, marca, barra lateral, pie, pestaña, sonda y arranque. El catálogo nuevo usa SKU de almacén; el seed reconoce los SKU antiguos y conserva sus claves iniciales, productos y actividad. Se mantienen esquema, roles, marcador persistido, cookie y espacios de intenciones. Las guías narrativas tienen nombres funcionales y los recibos originales conservan sus bytes.

## Verificaciones de esta revisión

| Verificación | Comando o método | Resultado actual |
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

Las verificaciones actuales se guardan separadas de las históricas en .local/editorial y .local/evidence/integration, unit, installation e interface. Una comprobación de título servido y bytes HTML no equivale a una comprobación visual en navegador. No se acredita el vínculo del puente por enfocar Chrome.

La copia de instalación identifica por archivo los bytes exactos y su normalización exclusivamente CRLF→LF. Los ajustes documentales, del detector y del controlador posteriores a esa copia se verifican en el árbol final; no se atribuyen al inventario de la copia anterior. Los 24 artefactos API/React se cotejan por bytes exactos entre ambas compilaciones, sin reutilizar huellas históricas.

## Verificación pendiente

Revisar visualmente el acceso y una vista con sesión en la ventana autorizada. El listado nativo no encontró una ventana con los anclajes requeridos. No se crearon pestañas, no se automatizaron ventanas ajenas y no se emitieron llamadas Playwright, incluida la lista de pestañas. El título, el arranque y el HTML se comprobaron mediante el proceso HTTP propio, sin atribuirles validación visual.

## Evidencias históricas conservadas

El [acta de cierre](CLOSURE.md) distingue 16 unitarias reproducidas, 56 pruebas PostgreSQL contrastadas, 99 fuentes y 24 artefactos del cierre. Los nuevos recuentos, compilaciones y huellas pertenecen al candidato actual y no se atribuyen a a0d3002. La referencia f6aeffe1bca503ac47a545eea0ff1bd7019111f1 identifica el comienzo de la validación final histórica.

Las guías de [inventario](evidencias/INVENTARIO.md), [reservas](evidencias/RESERVAS.md), [confirmación y accesos](evidencias/CONFIRMACION_Y_ACCESOS.md) e [instalación y aceptación](evidencias/INSTALACION_Y_ACEPTACION.md) mantienen resultados, métodos y límites anteriores. Los nombres de archivos incluidos en recibos y huellas históricas identifican esos commits, aunque las guías actuales tengan rutas funcionales. El generador histórico scripts/record-acceptance.mjs no se vuelve a ejecutar para esta revisión.

El [recibo original de aceptación](evidencias/entrega-4.json) conserva SHA-256 **3ed6e67e2005b27f708981db1061c6755f2e1f7a213bd63c1ecbd21f3489b86e**, calculado sobre sus bytes locales exactos, sin normalización. Los cuatro recibos permanecen intactos. Las fuentes nuevas se compilan con LF según .gitattributes; cada huella nueva identifica archivo y criterio de bytes. Una representación CRLF local no se confunde con los bytes LF de Git.

Los ensayos históricos fallidos corregidos, sus compensaciones y respaldos se conservan. La demostración final histórica utilizó V1-A-1796654538193 y V1-B-1796654538193, terminó A=10/0/10 y B=6/0/6 con cinco movimientos y la reserva original CONFIRMED. No se repite esa demostración para una revisión editorial.

## Límites

Validación local Windows con PostgreSQL 18.7 portable propio en 127.0.0.1:55432. La instalación nueva reutiliza ese servidor; un respaldo comprobado por hash y catálogo no acredita restauración ensayada. No se acredita TLS público, producción ni el adaptador CDP opcional. La ubicación personal y las afirmaciones antiguas sobre una pestaña abierta o cambios aún sin publicar se sustituyen por el estado comprobado de esta revisión.
