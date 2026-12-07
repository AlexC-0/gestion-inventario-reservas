# Reglas operativas P12

- Proyecto independiente de inventario y reservas. Trabajar solo en esta raíz y recursos P12 explícitos.
- No ejecutar staging, commit ni push; dejar los cambios preparados para revisión.
- No crear remotos, publicar, crear solicitudes de integración ni modificar historial.
- No intervenir en Salesforce ni reutilizar configuraciones, identidades o datos de otros proyectos.
- PostgreSQL real; base de pruebas independiente verificada antes de cualquier prueba.
- No instalar servicios globales ni borrar recursos ajenos. El seed conserva actividad.
- Secretos y sesiones exclusivamente en configuración local ignorada. Usar datos ficticios.
- Autorizar en servidor antes de consultar respuestas idempotentes. Validar rol vigente y usuario activo.
- Transacciones con un único cliente: clave idempotente, productos por UUID ascendente y después reserva.
- Bloquear existencias antes de decidir cambios; libro y auditoría sin UPDATE/DELETE para ejecución.
- No editar saldos directamente ni reescribir movimientos o estados terminales.
- Reservas y compensaciones se implementan en entregas posteriores.
- Mantener claves y cuerpos de intenciones pendientes ante errores de red.
- Usar únicamente la ventana de proyectos y pestaña actual del navegador conectado; no lanzar Chrome ni tocar formación.
- Documentar verificaciones ejecutadas y pendientes por separado, con comandos y resultados.
- Redacción técnica neutral, sin firmas, atribuciones de elaboración ni relatos personales.
