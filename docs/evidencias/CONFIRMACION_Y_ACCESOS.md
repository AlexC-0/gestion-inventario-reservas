# Confirmación, compensación y accesos

Fecha: 2026-12-07, Europe/Madrid. Entorno Windows x64, Node 24.13.0, npm 11.6.2 y PostgreSQL 18.7 real. Desarrollo p12_dev; integración p12_test, con las guardas de identidad existentes. Rol de aplicación sin propiedad ni superusuario.

Referencia histórica de partida: 83a23169c6b453cd15c5287bda27f93f034bb650. Raíz y remoto se verificaron mediante Git. En ese momento la V1 seguía abierta; el cierre posterior está en el [acta](../CLOSURE.md).

## Migración y conservación

1796655600000_confirmation_access.sql añade metadatos de confirmación, origen y referencias de movimientos, FK compuestas para producto/cantidad/línea, índices únicos por salida y compensación y auditoría de accesos. Amplía solo privilegios necesarios.

Antes/después se comparó JSON de filas ordenadas por clave, seleccionando exactamente las columnas anteriores. Desarrollo conservó 7 productos, 8 movimientos, 3 reservas y 3 sesiones; pruebas, 203 productos, 323 movimientos, 103 reservas y 56 sesiones. También coincidieron usuarios, existencias, operaciones, auditoría, líneas y eventos. Las filas previas de movimientos quedaron MANUAL.

Comando de aplicación y comparación: node --env-file=.env --import tsx .local/migrate-delivery-3.ts. La repetición mediante npm run db:migrate informó cero migraciones nuevas. Los recibos de validaciones anteriores y sus fuentes SQL originales permanecen sin cambios.

## Comandos y resultados

| Comando | Resultado |
| --- | --- |
| npm run typecheck | Correcto, API/web/herramientas/pruebas |
| npm run lint | Correcto |
| npm test | 16 pruebas correctas |
| npm run test:integration | 56 correctas sobre PostgreSQL real |
| npm run build | Compilaciones API y React correctas |
| npm run verify | Tipos, lint, unitarias, builds y revisión correctos |
| npm run db:migrate | Repetición sin cambios |
| npm run db:reconcile | Cero diferencias en p12_dev |
| npm run app:restart | Proceso propio de inventario iniciado y comprobado |
| npm audit | Resultado registrado en el recibo |

La suite conserva 33 regresiones de inventario y reservas, adaptando el antiguo 404 de confirmación y eliminando la simulación SQL de CONFIRMED. Añade 13 escenarios de confirmación/compensación y 10 de accesos. No utiliza mocks ni SQLite para acreditar transacciones.

## Escenarios y solapamiento real

| Escenario | Esperado y observado |
| --- | --- |
| Confirmación multilínea | Reducción conjunta F/R, D estable, dos salidas coincidentes y un evento terminal |
| Repetición | Igual clave reproduce éxito; claves distintas no repiten efectos; se conserva después de reiniciar API |
| Confirmar/cancelar | Un terminal y efectos concordantes; una respuesta 200 y otra 409 |
| Compensación | Inversión completa de entrada, salida manual y salida confirmada; original intacto y R estable |
| Límites | Rechazo de inactivo, invasión de reservado y exceso de físico; conflicto de cuerpo y original duplicado |
| Compensaciones simultáneas | Una respuesta 201, otra 409; un nuevo movimiento |
| Rollback | Fallo en segunda salida, libro de compensación o auditoría de acceso: ningún efecto ni clave parcial |
| Accesos | Alta/duplicado, roles, activación, contraseña, CSRF/origen y 401/403; sin secretos en respuestas/auditoría |
| Revocación durante espera | Sesión releída después del bloqueo; contraseña antigua no crea sesión después de un cambio concurrente |
| Conciliación | Mezcla de estados y compensación válida; diferencias de saldo y evento detectadas y revertidas en finally |

Una conexión propietaria mantiene el bloqueo de stock o el guard administrativo. Las peticiones se inician desde conexiones diferentes. pg_stat_activity y pg_blocking_pids observan al menos dos procesos en espera antes de liberarlo; no se añaden esperas artificiales al servidor.

La carrera del último administrador se ejecuta con dos instancias API y pools identificados por nombres distintos. Se aíslan dos administradores ficticios, se serializa con pg_advisory_xact_lock(12003,1), se comprueban 200 y 409 LAST_ACTIVE_ADMIN y se relee exactamente un administrador activo. Se repite invirtiendo el orden de actores y se restaura el estado anterior en finally.

Los fallos controlados usan triggers exclusivamente en p12_test, retirados en finally. Las discrepancias de auditoría se inducen dentro de una transacción propietaria revertida. Las cuentas ficticias de pruebas se desactivan al terminar sin borrar su historia. No se truncan datos.

## Recorridos React y SQL independiente

Se reutilizó únicamente la pestaña de inventario existente de la ventana Chrome de proyectos. Windows UI Automation verificó ventana, pestañas, URL localhost:3000 y primer plano. La entrada utilizó ratón Win32, SendInput Unicode, SendKeys y foco accesible comprobado para controles fuera de vista. No se emitieron eventos DOM ni se lanzaron navegadores nuevos.

El puente Playwright no pudo reconectarse con garantía de ventana y no se utilizó para acreditar los recorridos. Este límite no se presenta como una ejecución Playwright.

1. Comercial creó una reserva de dos productos nuevos, 3 unidades de A sobre 10 y 2 de B sobre 8. Confirmó con motivo; React mostró 7/0/7 y 6/0/6, estado Confirmada, evento y dos salidas relacionadas.
2. Operaciones abrió el historial de A, identificó la salida de confirmación y registró su compensación completa. React consultó el saldo actual: A=10/0/10. La reserva siguió CONFIRMED y B=6/0/6. La conciliación mostró nueve productos y cero diferencias.
3. Administración creó una cuenta ficticia ADMIN. Se inició sesión con ella, se observó una sesión en SQL y se cambió su propio rol a SALES desde React. La interfaz volvió al acceso; SQL confirmó cero sesiones y auditoría CREATED/UPDATED. Un nuevo login mostró Comercial sin navegación administrativa.

Productos: WEB3-A-1796651448877 y WEB3-B-1796651448975. Reserva ed26c315-9fa9-47b8-8974-fd338b2b906b. La prueba independiente .local/prove-web3.ts consultó cabecera, líneas/saldos, salidas, eventos, compensación, rol, sesiones y auditoría, y ejecutó la conciliación sin mutar datos.

El detalle privado conserva native-ui.jsonl, instantáneas de accesibilidad y web-sql-proof.json. No contiene contraseñas ni cookies. Los registros privados de migración se mantienen fuera del repositorio.

## Huellas y límites

[entrega-3.json](entrega-3.json) identifica archivos y SHA-256 de bytes locales exactos. El inventario añade una huella con normalización exclusivamente CRLF→LF para contrastar archivos de texto con Git. No elimina BOM, espacios, Unicode ni CR aislado. Los recibos históricos conservan su propio criterio.

El hash del build identifica el JavaScript servido durante los recorridos; una comprobación final confirma el HTML y los recursos servidos. No se ha actualizado el lockfile ni las dependencias.

Revisión editorial sobre archivos propios versionados y nuevos, instrucciones, comentarios, interfaz, metadatos y propuestas de commit. La revisión de secretos automatizada se acompaña de lectura contextual. No se reescribe historial remoto ni material externo.

En ese momento quedaban pendientes la aceptación final, la instalación vacía de la versión completa y la demostración de conjunto, acreditadas después en la [guía de instalación y aceptación](INSTALACION_Y_ACEPTACION.md). No se acredita un despliegue TLS real ni el adaptador CDP opcional. Estado histórico anterior al [cierre](../CLOSURE.md).

Esta guía conserva resultados históricos. Su recibo JSON original mantiene bytes, nombres internos y referencias al commit de validación; las rutas anteriores se pueden consultar en ese commit. Las verificaciones posteriores se registran en [estado](../STATUS.md).
