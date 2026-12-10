# Aceptación final de la V1

V1 cerrada técnicamente el 7 de diciembre de 2026 sobre a0d3002e8008fcff9db438e333f463586e932b3d. Todos los criterios A1–A9 están satisfechos en el entorno local documentado. La referencia f6aeffe1bca503ac47a545eea0ff1bd7019111f1 corresponde a la partida histórica de la validación final. El [acta de cierre](CLOSURE.md) distingue verificaciones reproducidas y contrastadas; el recibo histórico de aceptación se conserva sin reescribir.

## Matriz

| Criterio | Prueba o recorrido | Comando / evidencia | Observado | Estado |
| --- | --- | --- | --- | --- |
| A1 Inventario, reserva y confirmación | Integración y demostración React A/B | npm run test:integration; demo-proof.ts confirmed; demo-confirmed.json | 10→3→7/0/7; B=6/0/6; salida por línea y terminal único | Comprobado |
| A2 Cancelación | Reserva adicional de dos unidades y repetición en integración | demo-proof.ts cancelled; reservations-regression.json | A vuelve a 7/0/7; ningún movimiento físico nuevo | Comprobado |
| A3 Concurrencia | 20×2 sobre 10, reserva/salida, orden inverso, terminales y compensación | npm run test:integration; informes de reservas/inventario | 5 éxitos y 15 conflictos; efectos únicos y solapamiento nativo observado | Comprobado |
| A4 Reintentos y reinicio | Integración, proceso limpio y fallo real de red en React | clean-install.json; attempt-1/web-pending-restored.json | Mismo efecto tras reinicio; intención/cuerpo conservados al recargar; conflicto si cambia cuerpo | Comprobado |
| A5 Conciliación | SQL y aplicación, discrepancias reversibles en pruebas | npm run db:reconcile; demo-proof.ts final | 13 productos, cero diferencias; saldo/evento alterado detectado sin reparación automática | Comprobado |
| A6 Validaciones y permisos | API directa y rol SQL real; interfaz de tres roles | npm run test:integration; web-business-error.json | 400/401/403/409, CSRF/origen, propiedad, rol vigente e historia inmutable | Comprobado |
| A7 Instalación limpia | Copia completa, dependencias nuevas, base vacía y proceso real | npm run test:install; clean-candidate.json; clean-install.json | npm ci, tres migraciones, seed, React/API, 7/0/7, repetición íntegra y persistencia | Comprobado |
| A8 Correcciones | Entrada, salida manual y confirmada; carrera y rollback | inventory-new.json; demo-proof.ts compensated | Original intacto, compensación completa/única, R estable; no reabre confirmada | Comprobado |
| A9 Administración | Alta/roles/activación/contraseña, revocación y dos instancias | access.json; demo-proof.ts access-before/access-after/new-role | Sesiones 1→0, rol SALES al entrar; último administrador 200/409 y uno activo | Comprobado |

Los nombres JSON de la matriz corresponden al detalle privado conservado en .local/evidence/delivery-4. El [recibo](evidencias/entrega-4.json) recoge resultados sanitizados, comandos, huellas y relación con fuentes. [Evidencia resumida](evidencias/INSTALACION_Y_ACEPTACION.md).

## Demostración final reproducible

1. Ejecuta node --env-file=.env --import tsx scripts/demo-proof.ts prepare --run=un-identificador-nuevo. El comando usa creación exclusiva y conserva cualquier manifest anterior.
2. Como Operaciones, crea los dos productos indicados en demo.json desde React y registra entradas 10/8. Verifica explícitamente Entrada en el selector.
3. Como Comercial, reserva 3/2 y confirma; crea otra reserva de dos de A y cancélala.
4. Como Operaciones, compensa la salida de confirmación de A identificada por la reserva y su línea.
5. Como Administración, crea la cuenta ficticia del manifest con rol ADMIN; entra con ella, cambia su propio rol a Comercial y verifica el retorno al acceso. Conserva el administrador inicial.
6. Vuelve a entrar y comprueba Comercial. Consulta conciliación como Operaciones.
7. Tras cada fase ejecuta demo-proof.ts con el mismo --run y con entries, reserved, confirmed, cancel-reserved, cancelled, compensated, access-before, access-after, new-role o final. El comprobador solo consulta SQL y falla ante un resultado incorrecto.

Recorrido acreditado: V1-A-1796654538193 y V1-B-1796654538193. Resultado final A=10/0/10 y B=6/0/6, cinco movimientos y reserva original CONFIRMED.

La interfaz se verificó con Windows UI Automation, ratón, rueda y teclado Win32 en la pestaña de inventario existente. scripts/browser-native.ps1 -Action List identifica la ventana candidata; cada acción exige el identificador explícito, pestaña, URL y primer plano. Los selectores de dirección/rol comprueban su valor antes de continuar. No se usó Playwright ni eventos DOM.

## Ensayos conservados y límites

Un ensayo auxiliar del controlador seleccionó una entrada en lugar de una salida. Se conservó su libro y sus compensaciones, y se archivaron sus evidencias como fallido corregido. La demostración aceptada se repitió íntegra con otros productos y comprobaciones estrictas; sus cinco movimientos no incluyen ese ensayo.

Se comprobaron vacío, error de negocio, recuperación tras corte real del proceso y carga visible mediante un bloqueo SQL de prueba liberado sin modificar filas. Se cerró únicamente la pestaña auxiliar propia que ya no era necesaria. La aplicación quedó abierta en conciliación; no se utilizaron ventanas de formación.

La instalación usa una base vacía en el clúster de inventario existente: no equivale a reinstalar PostgreSQL. Los respaldos se comprobaron por catálogo y hash, y los archivos de bases por contenido y OID; no se ensayó restauración del dump. No se exige ni se acredita TLS público o el adaptador CDP opcional para esta V1 local.
