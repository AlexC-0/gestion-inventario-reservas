# Estado P12

Fecha: 2026-12-07, Europe/Madrid.

**Entrega 1 comprobada en el entorno local. V1 abierta.** Disponible en http://localhost:3000 con PostgreSQL 18.7 portable en 127.0.0.1:55432. Raíz y repositorio independientes: gestion-inventario-reservas; rama main, sin commits, staging ni remoto.

Implementado: login/logout, tres roles efectivos en servidor, catálogo con auditoría y activación, F/R/D, entradas/salidas con motivo, historial paginado, sesiones revocables, CSRF/origen, límite de login, idempotencia persistente y escrituras transaccionales con bloqueo de existencias. R=0 en esta fase.

| Verificación | Estado | Resultado |
| --- | --- | --- |
| Instalación de dependencias y lockfile | Comprobado | npm install; dependencias exactas; auditoría sin vulnerabilidades |
| Typecheck, lint y builds | Comprobado | API, React, herramientas y tests |
| Reglas y scrypt | Comprobado | 12 pruebas unitarias |
| HTTP y PostgreSQL real | Comprobado | 14 pruebas de integración en p12_test |
| Contención | Comprobado | Tres éxitos, siete conflictos, F=1; siete sesiones observadas esperando |
| Misma clave solapada | Comprobado | Esperas en clave y existencias; un movimiento |
| Rollback y timeout | Comprobado | Sin saldo/movimiento/clave parcial; reintento único; 503 a los 3 s |
| Permisos, validaciones y sesiones | Comprobado | 401/403/409, CHECK, libro/auditoría inmutables, revocación y límites |
| Conciliación SQL | Comprobado | F=SUM(delta), R=0 y D=F |
| Instalación limpia | Comprobado | p12_clean vacía; HTTP/web 200; migración y seed repetidos sin cambios |
| Recorrido React y reinicio API | Comprobado | SKU WEB-1796642512114; entrada 10, salida 3; 7/0/7 e historia persistidos |
| Puntero en primer plano | Limitado | El puente de navegador usa página en segundo plano; navegación por eventos y formularios con teclado |
| Adaptador CLI CDP | No ejecutado | El entorno actual usa puente de extensión |
| Revisión editorial y secretos | Comprobado | Archivos propios, instrucciones, metadatos y propuestas; secretos solo en configuración ignorada |

[Evidencias y método](evidencias/ENTREGA_1.md) y [recibo sanitizado](evidencias/entrega-1.json). Registros detallados privados en .local/evidence; el archivo de distribución y sus datos no se versionan.

La primera observación de contención usó un rol distinto y no podía ver las esperas. Se corrigió para observar con el mismo rol de ejecución; la suite final pasó sin ampliar privilegios.

La captura de diagnóstico del puente mostró un campo protegido; la credencial local afectada se sustituyó y sus sesiones se revocaron. Los materiales de evidencia conservados no contienen ese valor.

No hay recursos remotos ni historial de commits de P12 que revisar. No se modifica la aplicación ni el repositorio de otros proyectos.

Próximo bloque: entrega 2, reservas activas multilínea y cancelación, respetando orden de bloqueo y fuentes de F/R/D. La verificación del puntero en primer plano puede repetirse cuando el puente exponga la ventana activa. El cierre V1 queda para la entrega 4.
