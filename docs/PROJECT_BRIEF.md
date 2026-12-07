# Inventario y reservas de existencias

P12 permite controlar existencias y reservar unidades del mismo equipo sin comprometer dos veces el stock. Usa datos ficticios.

## Reglas V1

Físico F es la suma de deltas del libro; reservado R suma líneas de reservas ACTIVAS; disponible D=F-R. Siempre 0≤R≤F≤1.000.000.000. El alta comienza en cero y cualquier stock inicial se registra como movimiento. No hay edición directa de saldos.

Las cantidades son enteros de 1 a 1.000.000. Una reserva admite de 1 a 50 productos distintos, sin duplicados. Entrada q aumenta F; salida manual q reduce F y exige D≥q. Reservar aumenta R sin cambiar F. Una reserva multilínea se acepta entera o no retiene nada. Confirmar reduce F y R y genera una salida por producto; cancelar solo reduce R.

Las reservas nacen ACTIVAS y terminan CONFIRMADAS o CANCELADAS, sin reabrir ni editar cantidades. Cambiar una activa exige cancelar y crear otra. Repetir el mismo estado terminal devuelve éxito sin otro efecto; cruzar terminales devuelve 409. Confirmar ya consume stock y no exige otra salida manual.

Movimientos y eventos conservan actor, fecha UTC, motivo y referencias de operación/reserva. Son inmutables. Una corrección futura compensa todo el original con signo opuesto, motivo obligatorio y referencia única. No se compensa otra compensación y siempre se respetan F y R. Compensar una salida de confirmación no reabre la reserva.

SKU se normaliza con trim y mayúsculas, es único y no reutilizable. Se conserva el SKU al editar un producto. No se borran productos. Solo se desactivan con F=R=0; se pueden reactivar. La historia sigue accesible. Editar catálogo no cambia saldos.

## Permisos

Todos los roles consultan catálogo, F/R/D e historia del equipo. Operaciones mantiene catálogo y registra movimientos y futuras compensaciones, sin modificar reservas. Comercial crea reservas y confirma/cancela solo las propias, sin editar catálogo o movimientos. Administración reúne capacidades operativas y gestionará usuarios en entrega 3, conservando al menos un administrador activo. No hay registro público, SSO ni recuperación por correo.

## Entregas y aceptación

1. Login/logout y tres roles, catálogo, entradas/salidas, historial, PostgreSQL, idempotencia y contención. R=0; el servicio usa F-R.
2. Reservas multilínea activas y cancelación desde React; demostrar sobreventa, salidas frente a reservas, liberación y rollback multilínea.
3. Confirmación, compensación, conciliación completa y administración; demostrar carreras terminales, propiedad y revocación.
4. Correcciones, instalación limpia, demostración y matriz final, sin ampliar funciones.

La entrega 1 requiere recorrido React/API/PostgreSQL con 10 de entrada y 3 de salida, persistencia tras reinicio, permisos, idempotencia posterior y concurrente, rollback, conciliación SQL y seguridad verificados en base aislada. Diez salidas de 3 sobre 10 deben dar tres éxitos, siete conflictos y F=1, con solapamiento observado en PostgreSQL.

La V1 completa exige 10/3/confirmación→7/0/7; cancelación exacta; veinte reservas de 2 sobre 10→cinco éxitos/quince conflictos; carrera confirmar/cancelar con un único terminal; reintentos sin duplicación; conciliación física y reservada; permisos, cantidades y estados válidos; correcciones trazables e instalación reproducible. Cierre en entrega 4.

Fuera: pagos, facturación, transporte, varios almacenes, fracciones, lotes, series, expiración automática, confirmación parcial, integraciones, microservicios, colas, caché e infraestructura adicional. Reservas y compensaciones quedan diseñadas aquí y no se crean tablas vacías para ellas.
