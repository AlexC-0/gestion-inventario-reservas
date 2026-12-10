# Cierre técnico de la V1

Fecha: 7 de diciembre de 2026, Europe/Madrid.

Estado: **V1 cerrada técnicamente** en el entorno local documentado.

Commit validado: a0d3002e8008fcff9db438e333f463586e932b3d, rama main de gestion-inventario-reservas.

Los criterios [A1–A9](ACCEPTANCE.md) están satisfechos. No quedan pendientes bloqueantes del alcance V1. Las ampliaciones requieren una decisión independiente.

## Alcance de la revisión

| Verificación | Resultado registrado de cierre |
| --- | --- |
| Typecheck y lint | Reproducidos correctamente |
| Pruebas unitarias | 16 reproducidas correctamente |
| Compilaciones | API y React reproducidas correctamente |
| Fuentes | Correspondencia comprobada de 99 archivos |
| Artefactos | Correspondencia comprobada de 24 archivos |
| Instalación limpia | Contrastada mediante código y evidencias de instalación y aceptación |
| Integración PostgreSQL | 56 pruebas contrastadas mediante código y evidencias de instalación y aceptación |
| Demostración | Contrastada mediante código y evidencias de instalación y aceptación |

La revisión de cierre no vuelve a ejecutar instalación limpia, integración PostgreSQL o demostración. Sus ejecuciones reales y límites permanecen en las [evidencias de instalación y aceptación](evidencias/INSTALACION_Y_ACEPTACION.md).

Al registrar el acta se verificó por lectura que HEAD coincide con el commit validado, que sus 99 fuentes coinciden con las huellas LF del recibo y que los 24 artefactos locales coinciden por bytes exactos. Este registro documental no añade una ejecución de pruebas a las ya documentadas.

## Correspondencia y conservación

El [recibo original de aceptación](evidencias/entrega-4.json) se conserva intacto. Su SHA-256, obtenido desde el commit validado, es 3ed6e67e2005b27f708981db1061c6755f2e1f7a213bd63c1ecbd21f3489b86e.

Para fuentes se contrastaron los bytes de Git con normalización exclusivamente CRLF→LF contra lfSha256 del recibo. Para artefactos se compararon bytes locales exactos contra sha256. No se sustituyen huellas históricas ni se atribuyen al commit validado modificaciones documentales posteriores.

Se conservan las evidencias, recursos y límites de validación descritos en [STATUS](STATUS.md). El cierre técnico local no acredita despliegue público, operación en producción ni una ampliación de alcance.

La actualización de README, reglas y estado registra este cierre. No modifica funcionalidades, migraciones, datos ni historial Git.
