# Inventario y reservas de existencias

Inventario y reservas permite controlar existencias y reservar unidades del mismo equipo sin comprometer dos veces el stock. Usa datos ficticios.

## Reglas V1

Físico F es la suma de deltas del libro; reservado R suma líneas de reservas ACTIVAS; disponible D=F-R. Siempre 0≤R≤F≤1.000.000.000. El alta comienza en cero y cualquier stock inicial se registra como movimiento. No hay edición directa de saldos.

Las cantidades son enteros de 1 a 1.000.000. Una reserva admite de 1 a 50 productos distintos, sin duplicados. Entrada q aumenta F; salida manual q reduce F y exige D≥q. Reservar aumenta R sin cambiar F. Una reserva multilínea se acepta entera o no retiene nada. Confirmar reduce F y R y genera una salida por producto; cancelar solo reduce R.

Las reservas nacen ACTIVAS y terminan CONFIRMADAS o CANCELADAS, sin reabrir ni editar cantidades. Cambiar una activa exige cancelar y crear otra. Repetir el mismo estado terminal devuelve éxito sin otro efecto; cruzar terminales devuelve 409. Confirmar ya consume stock y no exige otra salida manual.

Movimientos y eventos conservan actor, fecha UTC, motivo y referencias de operación/reserva. Son inmutables. Una corrección compensa todo el original con signo opuesto, motivo obligatorio y referencia única. No se compensa otra compensación y siempre se respetan F y R. Compensar una salida de confirmación no reabre la reserva.

SKU se normaliza con trim y mayúsculas, es único y no reutilizable. Se conserva el SKU al editar un producto. No se borran productos. Solo se desactivan con F=R=0; se pueden reactivar. La historia sigue accesible. Editar catálogo no cambia saldos.

## Permisos

Todos los roles consultan catálogo, F/R/D e historia del equipo. Operaciones mantiene catálogo y registra movimientos y compensaciones, sin modificar reservas. Comercial crea reservas y confirma/cancela solo las propias, sin editar catálogo o movimientos. Administración reúne capacidades operativas y gestiona usuarios, conservando al menos un administrador activo. No hay registro público, SSO ni recuperación por correo.

## Capacidades y aceptación

1. Login/logout y tres roles, catálogo, entradas/salidas, historial, PostgreSQL, idempotencia y contención. En la validación inicial R=0; el servicio usa F-R.
2. Reservas multilínea activas y cancelación desde React; demostrar sobreventa, salidas frente a reservas, liberación y rollback multilínea.
3. Confirmación, compensación, conciliación completa y administración; demostrar carreras terminales, propiedad y revocación.
4. Correcciones, instalación limpia, demostración y matriz final, sin ampliar funciones.

La validación de inventario requiere recorrido React/API/PostgreSQL con 10 de entrada y 3 de salida, persistencia tras reinicio, permisos, idempotencia posterior y concurrente, rollback, conciliación SQL y seguridad verificados en base aislada. Diez salidas de 3 sobre 10 deben dar tres éxitos, siete conflictos y F=1, con solapamiento observado en PostgreSQL.

La V1 completa exige 10/3/confirmación→7/0/7; cancelación exacta; veinte reservas de 2 sobre 10→cinco éxitos/quince conflictos; carrera confirmar/cancelar con un único terminal; reintentos sin duplicación; conciliación física y reservada; permisos, cantidades y estados válidos; correcciones trazables e instalación reproducible. El cierre conserva la matriz de aceptación.

Fuera: pagos, facturación, transporte, varios almacenes, fracciones, lotes, series, expiración automática, confirmación parcial, integraciones, microservicios, colas, caché e infraestructura adicional. Las reservas activas y cancelación están implementadas. Confirmación, compensaciones y administración están implementadas y comprobadas.

## Aceptación de reservas

Comprobadas creación/cancelación React–PostgreSQL, reserva multilínea atómica, 20×2 sobre 10 con cinco éxitos/quince conflictos, carrera salida/reserva con un único ganador, cancelaciones idempotentes, propiedad y roles vigentes, rollback, historia inmutable, límites y conciliación de ambas fuentes. Las 14 pruebas de regresión de inventario se ejecutan junto a los 19 escenarios nuevos. Las limitaciones del puente de navegador se distinguen del resultado funcional en STATUS y evidencias.

## Aceptación de confirmación y accesos

Comprobadas confirmación multilínea, una salida por línea, repetición sin efectos, compensación completa de entrada, salida manual y salida confirmada, accesos revocables y conciliación de saldos/trazas. Se ejecutaron 56 pruebas PostgreSQL y tres recorridos React mediante entrada nativa de Windows en la pestaña de inventario existente, con SQL independiente. La garantía del último administrador se verificó entre dos instancias y con orden de llegada invertido. Las evidencias distinguen la entrada nativa de la conexión opcional que no se pudo verificar.

La validación final acredita instalación limpia y demostración de conjunto. La [matriz final A1–A9](ACCEPTANCE.md) está satisfecha en el entorno local documentado. V1 cerrada técnicamente el 7 de diciembre de 2026 sobre a0d3002e8008fcff9db438e333f463586e932b3d; [acta de cierre](CLOSURE.md). Sin pendientes bloqueantes del alcance V1. Las ampliaciones requieren una decisión independiente.

## Acceso temporal de visitantes

La [demostración independiente](DEMONSTRATION.md) permite a un visitante explorar un almacén ficticio y gestionar sus propias reservas. La caducidad afecta a la sesión de demostración. Las reservas del equipo conservan las reglas de la V1.
