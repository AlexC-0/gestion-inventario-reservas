# Estado P12

Fecha: 2026-12-07, Europe/Madrid.

**Entrega 2 comprobada en el entorno local. V1 abierta.** Aplicación en http://localhost:3000; PostgreSQL 18.7 propio en 127.0.0.1:55432.

Raíz: C:/Users/kaosk/source/repos/gestion-inventario-reservas. Rama main. HEAD de partida y actual: 77512556ffa6bcbdabc03291099aefe859138e03. Remoto origin: https://github.com/AlexC-0/gestion-inventario-reservas.git. Las modificaciones de entrega 2 permanecen locales.

Implementado: creación de reservas de 1 a 50 productos, detalle y eventos, consulta paginada por estado/ámbito, cancelación propia para Comercial y de equipo para Administración, idempotencia compartida con movimientos, bloqueo UUID ascendente y conciliación física/reservada. Operaciones consulta reservas. Las entradas/salidas, sesiones y catálogo de entrega 1 conservan su funcionamiento.

| Verificación | Estado | Resultado |
| --- | --- | --- |
| Migración incremental | Comprobado | Nueva migración; tablas anteriores idénticas antes/después en desarrollo y pruebas |
| Tipos, lint y builds | Comprobado | API, React, herramientas y pruebas |
| Pruebas unitarias | Comprobado | 16 correctas |
| Integración PostgreSQL | Comprobado | 33 correctas: 14 de regresión y 19 de reservas |
| Veinte reservas sobre diez unidades | Comprobado | 5 éxitos y 15 conflictos; F=10/R=10/D=0 |
| Carrera reserva/salida | Comprobado | Solo una gana; D=3 |
| Idempotencia y cancelaciones | Comprobado | Clave compartida, reordenación/caso UUID, reinicios y una sola liberación |
| Rollback multilínea y de cancelación | Comprobado | Sin estado, retenciones, líneas, eventos o claves parciales |
| Permisos | Comprobado | Rol y usuario vigentes, propiedad antes de replay; historia inmutable con rol real |
| Fronteras | Comprobado | 50 productos y 1.000.000 unidades; entradas inválidas rechazadas |
| Conciliación | Comprobado | F=libro, R=líneas ACTIVAS, D=F-R; discrepancia inducida detectada |
| Recorrido React | Comprobado | Comercial reserva 3/2 y cancela; liberación exacta; Operaciones consulta una reserva ACTIVA sin acciones de escritura |
| Interacción nativa del navegador | Limitado | Extension-Bridge; recorrido funcional mediante eventos DOM, sin acreditar íntegramente puntero/teclado nativos |
| Revisión editorial y secretos | Comprobado | Archivos propios, instrucciones, metadatos y propuestas; secretos excluidos |

[Evidencias de entrega 2](evidencias/ENTREGA_2.md), [recibo](evidencias/entrega-2.json). Detalle privado en .local/evidence/delivery-2.

Se conservan las [evidencias históricas de entrega 1](evidencias/ENTREGA_1.md) y su recibo original, sin alterar sus resultados o hashes.

La migración conservó los 3 productos, 4 movimientos y 1 sesión anteriores de desarrollo, y los 56 productos, 116 movimientos y 30 sesiones anteriores de pruebas; también se compararon usuarios, existencias, operaciones y auditoría por contenido.

Hallazgo corregido: los motivos con texto conservado necesitaban nombres accesibles explícitos para el puente. El recorrido final se repitió con productos nuevos. El primer ensayo cancelado se conserva.

Recorrido final: WEB-R2-A-1796646556980 y WEB-R2-B-1796646557079. Reserva cancelada 606c80da; reserva activa adicional ca798531 para acreditar solo lectura con Operaciones. Esta última conserva una unidad reservada del primer producto: 10/1/9. Las cancelaciones no añadieron movimientos físicos.

Confirmación, compensaciones y administración de usuarios siguen pendientes de entrega 3. No se ha cerrado la V1. El adaptador CDP opcional y un despliegue TLS real no se han ejecutado. Próximo bloque: entrega 3.
