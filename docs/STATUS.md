# Estado P12

Fecha: 2026-12-07, Europe/Madrid.

**Entrega 3 comprobada localmente. V1 abierta.** Aplicación en http://localhost:3000 y PostgreSQL 18.7 propio en 127.0.0.1:55432.

Raíz Git: C:/Users/kaosk/source/repos/gestion-inventario-reservas. Rama main. Referencia de partida de entrega 3: 83a23169c6b453cd15c5287bda27f93f034bb650. HEAD observado al preparar este recibo: esa misma referencia; los cambios permanecen locales, sin staging. origin: https://github.com/AlexC-0/gestion-inventario-reservas.git. Tras una publicación posterior debe consultarse Git para conocer el HEAD nuevo.

Implementadas confirmación multilínea, compensación completa de movimientos, administración de usuarios y sesiones revocables, auditoría de accesos y conciliación de saldos y trazas. React expone las tres funcionalidades con permisos y manejo de errores. Se conservan catálogo, movimientos, reservas y cancelación de entregas anteriores.

| Verificación | Estado | Resultado |
| --- | --- | --- |
| Migración incremental | Comprobado | 1796655600000_confirmation_access.sql; columnas anteriores idénticas antes/después en desarrollo y pruebas |
| Tipos, lint y builds | Comprobado | API, React, herramientas y pruebas |
| Unitarias | Comprobado | 16 correctas; incluye aislamiento de confirmación pendiente |
| PostgreSQL | Comprobado | 56 correctas: 14 inventario, 19 reservas adaptadas, 13 confirmación/compensación y 10 accesos |
| Confirmación | Comprobado | F y R disminuyen conjuntamente; D conserva valor; salida única por línea y terminal único |
| Concurrencia | Comprobado | Igual/distinta clave, confirmar/cancelar y compensaciones; conexiones distintas y esperas observadas |
| Reinicio e idempotencia | Comprobado | Respuestas conservadas; no duplica salidas, eventos ni compensación |
| Rollback | Comprobado | Fallos de segunda salida, compensación y auditoría revierten todos los efectos; triggers retirados |
| Permisos | Comprobado | Propiedad, rol, sesión, CSRF, origen; historia inmutable con rol mínimo |
| Revocación | Comprobado | Cambio de rol/activación/contraseña; relectura de sesión posterior al bloqueo y protección de login concurrente |
| Último administrador | Comprobado | Dos instancias, dos órdenes de llegada: 200/409 LAST_ACTIVE_ADMIN y exactamente un administrador activo |
| Conciliación | Comprobado | Saldos y trazas en una instantánea; diferencia inducida de saldo/evento detectada y revertida |
| Recorridos React | Comprobado | Comercial confirma dos líneas; Operaciones compensa una salida; Administración crea cuenta y revoca su propia sesión al cambiar rol |
| Corroboración SQL web | Comprobado | Reserva CONFIRMED, dos salidas, una compensación, cero sesiones tras revocar, dos auditorías |
| Método del navegador | Limitado | Puente Playwright no reconectado; recorrido ejecutado mediante automatización nativa de Windows en la ventana P12 existente |
| Revisión editorial y secretos | Comprobado | Archivos propios, comentarios, interfaz, instrucciones, metadatos y propuestas; secretos locales excluidos |

Migración: se conservaron 7 productos, 8 movimientos, 3 reservas y 3 sesiones de desarrollo; 203 productos, 323 movimientos, 103 reservas y 56 sesiones de pruebas. Se compararon además usuarios, existencias, operaciones, líneas, eventos y auditoría por todas las columnas anteriores. Los movimientos previos quedaron MANUAL. No se reescribieron migraciones aplicadas ni evidencias históricas.

Recorrido web: WEB3-A-1796651448877 y WEB3-B-1796651448975. Reserva ed26c315, 3/2 unidades: al confirmar 7/0/7 y 6/0/6. Compensar la salida de A deja 10/0/10 y 6/0/6 con la reserva todavía CONFIRMED. Cuenta ficticia web3-1796651448877: alta ADMIN, sesión observada, autocambio SALES, cero sesiones inmediatamente después y nuevo login con rol Comercial. El administrador inicial se conserva.

La ventana nativa se identifica por sus pestañas de proyecto y por la pestaña P12 en localhost:3000; se comprueban ventana, pestaña, URL y primer plano antes de entrada. No se utilizaron eventos DOM para estos recorridos. El puente Playwright no acredita ejecución de entrega 3. El adaptador CDP opcional, un despliegue TLS real y la instalación limpia de la versión actual no se han ejecutado.

[Evidencia de entrega 3](evidencias/ENTREGA_3.md), [recibo](evidencias/entrega-3.json). Evidencia privada en .local/evidence/delivery-3. Se conservan las evidencias históricas de [entrega 1](evidencias/ENTREGA_1.md) y [entrega 2](evidencias/ENTREGA_2.md), con sus hashes originales.

Próximo bloque: entrega 4, aceptación final, instalación reproducible y demostración sobre las funcionalidades existentes. No se publica ni se cierra automáticamente la V1.
