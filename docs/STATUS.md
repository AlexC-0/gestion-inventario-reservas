# Estado P12

Fecha: 2026-12-07, Europe/Madrid.

**V1 cerrada técnicamente el 7 de diciembre de 2026.** Commit validado: a0d3002e8008fcff9db438e333f463586e932b3d. Criterios A1–A9 satisfechos en el entorno local documentado, sin pendientes bloqueantes del alcance.

Raíz: C:/Users/kaosk/source/repos/gestion-inventario-reservas. Rama main. HEAD observado al registrar el cierre: a0d3002e8008fcff9db438e333f463586e932b3d. origin: https://github.com/AlexC-0/gestion-inventario-reservas.git. La referencia f6aeffe1bca503ac47a545eea0ff1bd7019111f1 permanece como partida histórica de entrega 4. La actualización documental de cierre es posterior al commit validado y permanece local, sin staging.

## Revisión de cierre

Se registran como reproducidos en la revisión typecheck, lint, 16 unitarias y builds de API/React, y como comprobada la correspondencia de 99 fuentes y 24 artefactos. Instalación limpia, 56 pruebas PostgreSQL y demostración se contrastaron mediante código y evidencias publicadas, sin nueva ejecución de esas tres verificaciones en la revisión de cierre.

El registro documental añadió un cotejo de las 99 huellas del commit y los 24 artefactos locales contra el recibo, sin repetir pruebas. [Acta y alcance del cierre](CLOSURE.md).

## Resultado

| Área | Estado | Evidencia |
| --- | --- | --- |
| Alcance funcional | Comprobado | Catálogo, libro, reservas, terminales, compensación, accesos y conciliación |
| Regresión | Comprobado | 16 unitarias y 56 PostgreSQL, sin fallos |
| Instalación limpia actual | Comprobado | Copia íntegra, npm ci, tres migraciones, seed y proceso real 3001 |
| Persistencia y repetición | Comprobado | Todas las tablas conservadas; sesión y respuesta después del reinicio |
| Demostración React | Comprobado | A/B, confirmación, cancelación, compensación y revocación; SQL por fase |
| Interfaz | Comprobado | Tres roles, teclado, vacío, carga, error y recuperación de intención tras fallo de red |
| Concurrencia y seguridad | Comprobado | Solapamientos nativos, rollback, revocación durante espera y último administrador entre dos instancias |
| Conciliación final | Comprobado | 13 productos y cero diferencias |
| Correspondencia | Comprobado | 24 artefactos idénticos entre compilaciones LF; recursos servidos comprobados |
| Dependencias y revisión | Comprobado | Cero vulnerabilidades; revisión editorial y de secretos de archivos propios |

[ACCEPTANCE.md](ACCEPTANCE.md) contiene la matriz y la demostración. [ENTREGA_4.md](evidencias/ENTREGA_4.md) explica recursos, resultados y límites. [entrega-4.json](evidencias/entrega-4.json) registra las huellas. [Ficha técnica](TECHNICAL_PROFILE.md).

Los cambios de esta entrega amplían herramientas de instalación/validación y automatización nativa, conservan evidencias históricas y consolidan documentación. No amplían funcionalidades del producto. Se corrigieron comparaciones/plazos del ensayo y la selección/desplazamiento del controlador nativo; no se editaron saldos ni historia para obtener los resultados.

La demostración final usa V1-A-1796654538193 y V1-B-1796654538193: A=10/0/10, B=6/0/6 y cinco movimientos, con reserva CONFIRMED. Un ensayo auxiliar fallido y corregido permanece separado y conciliado. Las bases limpias anteriores se conservan archivadas y respaldadas; p12_clean contiene el ensayo V1 final.

La aplicación sigue en http://localhost:3000, dentro de la pestaña P12 autorizada y con conciliación visible. Se cerró la pestaña auxiliar propia que dejó de ser necesaria. No se utilizó el puente Playwright al no estar verificado, ni se abrieron otros navegadores.

## Límites

Validación local Windows con PostgreSQL 18.7 portable propio en 127.0.0.1:55432. La instalación vacía reutiliza ese servidor; los dumps se verificaron por hash y catálogo, sin restauración ensayada. No se acredita TLS público ni el adaptador CDP opcional. Estas limitaciones no dejan criterios locales de aceptación pendientes.

Evidencias históricas de entregas [1](evidencias/ENTREGA_1.md), [2](evidencias/ENTREGA_2.md) y [3](evidencias/ENTREGA_3.md), sin reescritura. Detalle privado actual en .local/evidence/delivery-4.

La revisión final de cierre está completada. No quedan pendientes bloqueantes de V1. Las ampliaciones requieren una decisión independiente.
