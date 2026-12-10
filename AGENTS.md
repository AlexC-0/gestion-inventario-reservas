# Reglas operativas de inventario y reservas

- Proyecto independiente de inventario y reservas. Trabajar solo en esta raíz y recursos de inventario explícitos.
- No ejecutar staging, commit ni push; dejar los cambios preparados para revisión.
- No crear remotos, publicar, crear solicitudes de integración ni modificar historial.
- No intervenir en otros proyectos ni reutilizar sus configuraciones, identidades o datos.
- PostgreSQL real; base de pruebas independiente verificada antes de cualquier prueba.
- No instalar servicios globales ni borrar recursos ajenos. El seed conserva actividad.
- Secretos y sesiones exclusivamente en configuración local ignorada. Usar datos ficticios.
- Autorizar en servidor antes de consultar respuestas idempotentes. Validar rol vigente y usuario activo.
- Transacciones con un único cliente: clave idempotente, productos por UUID ascendente y después reserva.
- Bloquear existencias antes de decidir cambios; libro y auditoría sin UPDATE/DELETE para ejecución.
- No editar saldos directamente ni reescribir movimientos o estados terminales.
- Reservas, confirmación multilínea, cancelación, compensación completa y administración de accesos implementadas. V1 cerrada técnicamente el 2026-12-07 sobre a0d3002e8008fcff9db438e333f463586e932b3d. Las ampliaciones requieren una decisión independiente.
- Normalizar UUID antes de detectar duplicados, ordenar bloqueos y calcular huellas; el orden del cuerpo no cambia una creación equivalente.
- Cancelar exige permiso y propiedad vigentes antes de replay, existencias ordenadas y después cabecera bloqueada. Los terminales no se reabren.
- Mantener claves compartidas por actor entre movimientos y reservas; intenciones de presentación separadas por actor y operación sin sobrescribir movimientos pendientes.
- Líneas y eventos son inmutables. La cabecera solo permite campos de transición; sin PATCH genérico ni borrado.
- Conciliar F/libro y R/líneas ACTIVAS preagregadas por separado, más trazas de terminales, salidas y compensaciones, en una misma instantánea de solo lectura. El comando falla ante discrepancias.
- Conservar evidencias históricas de inventario, reservas, confirmación y accesos, instalación y aceptación, y el acta de cierre. Identificar archivo y criterio de bytes de cada hash nuevo; distinguir CRLF local y LF de Git.
- Mantener claves y cuerpos de intenciones pendientes ante errores de red.
- Playwright se limita a la ventana de Chrome identificada por Definición P12 Inventario, Your Repositories y Inventario y reservas; el título anterior P12 · Inventario solo se admite para recargar la pestaña existente. Las pestañas y conexiones nuevas solo pertenecen a esa ventana.
- Antes de cualquier llamada Playwright, incluida la lista de pestañas, verificar el vínculo del puente con esa ventana. Cambiar el foco de Chrome no verifica ni cambia ese vínculo.
- No ejecutar llamadas Playwright si el vínculo apunta a formación u otra ventana o no puede verificarse. Continuar trabajo local independiente; no cerrar navegadores o pestañas ajenos para intentar corregir la conexión.
- Documentar verificaciones ejecutadas y pendientes por separado, con comandos y resultados.
- Redacción técnica neutral, sin firmas, atribuciones de elaboración ni relatos personales.

- Confirmar reduce F y R conjuntamente; una salida por línea y un terminal. Nunca registrar otra salida manual por lo confirmado.
- Compensar conserva el original, invierte toda su cantidad, no modifica R ni reabre reservas. Una referencia única por original; no compensar compensaciones.
- Cambios de rol, activación o contraseña revocan sesiones en la misma transacción que auditoría. Consultar la sesión de nuevo después del bloqueo de autorización.
- Serializar administración con el guard transaccional PostgreSQL y releer administradores activos. Conservar al menos uno; no usar mutex de proceso.
- No guardar cuerpos o huellas rápidas de contraseñas en operaciones ni auditoría. Los formularios de acceso no persisten credenciales ni se reintentan automáticamente.
- Las pruebas de acceso usan cuentas ficticias aisladas y restauran estados anteriores; retirar fallos controlados en finally y conservar historia.
- La automatización nativa de interfaz exige verificar ventana de proyectos, pestaña de inventario existente, URL local y primer plano. Documentar el método real y distinguirlo de Playwright o eventos DOM.

- Conservar la matriz A1–A9 y el recibo original de aceptación sin regenerarlo para cambios documentales posteriores. El acta de cierre vincula la aceptación al commit validado; distinguirlo de nuevas modificaciones y publicación.
- No presentar p12_clean como vacía si tiene objetos. El archivo exige nombre explícito, respaldo, identidad/propiedad, ausencia de otras sesiones y conservación de contenido/OID; no repetir archivos existentes.
- La instalación copia todo el candidato actual sin node_modules, dist, .env, .local ni datos de desarrollo. npm ci y build de producción; proceso propio en 3001 con origen alineado.
- Compilar con LF de .gitattributes y registrar bytes exactos. El SQL multilínea conserva saltos: no reutilizar hashes históricos ni confundir CRLF con cambios funcionales.
- Preservar ensayos fallidos corregidos y separarlos de la demostración final. No editar historia o saldos para obtener aceptación.
- Cerrar solo pestañas y conexiones propias cuya función haya terminado, únicamente en la ventana de inventario identificada. Conservar las del usuario y las necesarias para operar.
- No iniciar otra versión, ampliar funciones ni repetir baterías ya correctas sin cambios o incertidumbre que lo justifiquen.

- Textos públicos: Inventario y reservas. Conservar el marcador técnico solo en identificadores técnicos compatibles, anclajes de la ventana autorizada y referencias históricas concretas. No cambiar resource_identity.project, el esquema/roles, p12_session ni p12.pending.* por motivos editoriales.
- Las nuevas altas de demostración usan SKU de almacén; reconocer los alias históricos y sus claves seed:v1:<sku> sin modificar productos mantenidos por el usuario.
- Resolver la identidad de demostración con la operación persistida del actor y su movimiento, nunca por prioridad de SKU ni por nombres editables. Validar todo el catálogo antes de registrar entradas; rechazar datos ambiguos.
- Las pruebas de carga usan esquemas propios aislados en p12_test, con SQL y roles reales y sin modificar el esquema operativo ni sus datos. Conservar los fixtures y separar los ensayos fallidos de la validación final.
- Los recibos JSON originales son inmutables. Las guías narrativas tienen rutas funcionales; las rutas antiguas del inventario de hashes siguen identificando el commit histórico. Guardar verificaciones nuevas separadas del cierre.
- Los títulos de cambios y las salidas usan nombres del dominio, sin numeraciones de entregas ni atribuciones personales.
- El detector revisa archivos propios nuevos y existentes, incluidos nombres y evidencias. Las excepciones se limitan a identificadores técnicos concretos en sus consumidores, anclajes de la ventana autorizada y recibos originales comprobados por bytes; no excluir carpetas completas.
