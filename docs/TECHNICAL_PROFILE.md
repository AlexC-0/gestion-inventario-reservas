# Ficha técnica de la V1

## Problema, usuarios y alcance

Un equipo necesita reservar existencias sin comprometer dos veces las mismas unidades y corregir errores conservando el historial. Comercial gestiona sus reservas; Operaciones, catálogo y libro; Administración, accesos y operaciones de equipo.

La V1 local incluye catálogo, entradas/salidas, reservas multilínea, confirmación, cancelación, compensación completa, sesiones revocables y conciliación. No incluye pagos, varios almacenes, fracciones, transporte ni integraciones.

## Tecnología y decisiones defendibles

React y TypeScript para la interfaz; Fastify para HTTP y validación; pg y PostgreSQL real para persistencia, bloqueos y restricciones; migraciones SQL versionadas; Vitest para reglas e integración. npm workspaces mantiene dos aplicaciones y un lockfile.

Las transacciones comparten un cliente; las claves idempotentes evitan repetir una intención confirmada; el orden UUID estable coordina filas; los movimientos y auditorías no se editan. Un guard PostgreSQL protege el último administrador entre instancias. La conciliación compara fuentes en una instantánea consistente. [Decisiones y ejemplos](DECISIONS.md).

## Evidencia y límites

El cierre del 7 de diciembre de 2026 acredita 16 pruebas unitarias y 56 PostgreSQL, incluida contención observada, fallos controlados y revocación durante esperas. Instalación funcional con dependencias limpias, base vacía, proceso real, repetición y reinicio. Demostración React con SQL independiente y comparación exacta de artefactos.

El entorno es local Windows y PostgreSQL portable propio. La validación no acredita producción, carga empresarial, operación de infraestructura pública ni experiencia laboral. El método de interfaz y los límites opcionales de navegador/TLS se detallan en [aceptación](ACCEPTANCE.md).

## Competencias observables

El código y las evidencias permiten examinar diseño de API, transacciones, autorización, modelado relacional, restricciones, concurrencia, pruebas de fallos, recuperación de intenciones y documentación reproducible. La existencia del proyecto no demuestra por sí sola dominio individual: estas competencias deben poder explicarse y reproducirse.

## Descripción para portfolio

Aplicación local de inventario y reservas con React, TypeScript y PostgreSQL. Evita sobreventa mediante transacciones y bloqueos ordenados, conserva correcciones trazables y administra sesiones revocables. Incluye aceptación reproducible, instalación limpia y demostración contrastada con SQL.

Posibles puntos de CV, si se pueden defender técnicamente:

- Proyecto personal: implementación de inventario y reservas con API, interfaz y PostgreSQL.
- Validación de idempotencia, rollback y concurrencia con pruebas sobre PostgreSQL real.
- Preparación de una instalación limpia, demostración y matriz de aceptación con evidencias.

## Preguntas para explicar el proyecto

1. ¿Qué evita una transacción y qué evita una clave idempotente? Atomicidad frente a repetición de una intención.
2. ¿Por qué bloquear existencias y ordenar UUID? Para decidir sobre el saldo vigente y reducir ciclos de espera.
3. ¿Por qué confirmar conserva D? Porque resta la misma cantidad de F y R.
4. ¿Por qué cancelar no crea una entrada? Libera una retención sin devolver unidades físicas.
5. ¿Por qué compensar conserva el original? La corrección debe poder reconstruirse y auditarse.
6. ¿Cómo evita la conciliación multiplicar cantidades por JOIN? Preagrega las fuentes por separado.
7. ¿Qué ocurre si se revoca una sesión durante una espera? Se relee después del bloqueo.
8. ¿Cómo se conserva un administrador entre dos procesos? Con un bloqueo transaccional común y relectura del conjunto activo.
9. ¿Qué prueba una instalación vacía en el clúster existente? Preparación de aplicación y base; no reinstalación del servidor.
10. ¿Por qué pueden diferir hashes al compilar SQL multilínea? Los saltos del literal pueden conservar CRLF; la comparación debe declarar sus bytes y normalización.

La demostración y los comandos están en [README](../README.md); los resultados y recibos, en [STATUS](STATUS.md). La ficha no acredita publicación ni cambios en perfiles externos.
