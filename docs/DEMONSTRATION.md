# Demostración de inventario y reservas

Un equipo de almacén y ventas puede preparar un pedido sin comprometer dos veces las mismas unidades. La demostración permite probar esa decisión con datos ficticios, sin cuenta personal. Es una ampliación local independiente del [cierre de la V1](CLOSURE.md).

## Probar una reserva

1. Abre [Inventario y reservas](http://127.0.0.1:3100) y pulsa **Explorar demostración**. La guía del catálogo es opcional.
2. En la caja apilable de 40 L, reserva 3 unidades con el motivo «Preparar envío». Quedan 10 físicas, 3 reservadas y 7 disponibles.
3. Confirma la reserva. Pasan a ser 7 físicas, 0 reservadas y 7 disponibles. El detalle del producto muestra la recepción inicial y una salida.
4. Reinicia y repite la reserva. Si la cancelas, recuperas 10 físicas, 0 reservadas y 10 disponibles.
5. Prueba a reservar 3 cajas y 3 estantes. Solo hay 2 estantes. La operación se rechaza completa y puedes corregir las cantidades.

Las dos plazas incluyen cajas, estantes, cinta, sobres, etiquetas y guantes. Los saldos iniciales son 10, 2, 36, 60, 8 y 1, respectivamente. No introduzcas datos personales en los motivos.

Las pestañas que comparten cookies comparten la visita. Para observar dos visitas simultáneas hacen falta dos contextos con cookies independientes. Una tercera visita recibe un aviso de capacidad y puede volver a intentarlo después.

## Preparación local

Se parte de las dependencias y del PostgreSQL propio descritos en el [README](../README.md). En una instalación nueva prepara primero el entorno ordinario. Ejecuta los comandos desde la raíz. La aplicación de equipo conserva su acceso en http://localhost:3000 y no activa la demostración.

Con el clúster disponible, genera las configuraciones una vez. Se rechaza la sobrescritura de configuraciones existentes.

~~~powershell
npm run demo:configure
~~~

Prepara exclusivamente los dos destinos de demostración.

~~~powershell
npm run demo:bootstrap
npm run demo:migrate
npm run demo:seed
npm run demo:check
~~~

El arranque en primer plano sirve la aplicación compilada. Para detenerlo utiliza Ctrl+C en esa terminal.

~~~powershell
npm run build
npm run demo:start
~~~

Para reanudar después de detener el clúster, usa `npm run db:up` y el comando de inicio. En Windows también se puede iniciar en segundo plano.

~~~powershell
npm run demo:background
~~~

La parada en segundo plano comprueba el registro del proceso, el PID, el ejecutable, la configuración y la ruta del servidor.

~~~powershell
npm run demo:stop
~~~

La parada de la demostración deja disponible PostgreSQL para los demás usos de inventario. La [sonda de disponibilidad](http://127.0.0.1:3100/api/health) verifica las dos bases y devuelve `status=ok`, `mode=demo` y la duración en segundos. La conciliación por consola comprueba saldos y trazas y falla ante diferencias.

### Configuración privada

| Recurso | Uso |
| --- | --- |
| `.local/visitors/demo.env` | Perfil `VISITOR_MODE=demo`, identificador de instalación, contraseña de ejecución, origen y duración |
| `.local/visitors/demo.owner.env` | Credencial del propietario para migración, carga y restauración operativa |
| `.local/visitors/trial.env` y `trial.owner.env` | Perfil y secretos distintos para las pruebas de visitantes |
| `VISITOR_ORIGIN` | Origen exacto `http://127.0.0.1:3100` en local. HTTPS exige cookie Secure. El modo de producción rechaza HTTP |
| `VISITOR_TTL_SECONDS` | Duración de cada nueva sesión entre 60 y 7200 segundos. Valor inicial de 1800. Reinicia el proceso para aplicar cambios |

La generación utiliza secretos aleatorios y creación exclusiva. Conserva los archivos privados. La configuración web se limita a su perfil de ejecución. El aprovisionamiento local es el único paso que lee el acceso de creación de recursos del clúster desde `.env`.

## Separación de datos y privilegios

| Destino | Propietario | Ejecución | Puerto HTTP |
| --- | --- | --- | --- |
| `inventory_demo_a` y `inventory_demo_b` | `inventory_demo_owner` | `inventory_demo_web` | 3100 |
| `inventory_trial_a` y `inventory_trial_b` | `inventory_trial_owner` | `inventory_trial_web` | 3101 en el ensayo HTTP |

Cada plaza dispone de base, productos, movimientos, reservas, auditoría, claves y sesión propios. Los dos grupos de conexiones del servidor admiten hasta cuatro clientes cada uno. No se crean bases ni procesos por visitante. El servidor de datos escucha en 127.0.0.1:55432. El aprovisionamiento comprueba también el directorio del clúster, las identidades y la propiedad. Rechaza recursos ajenos.

Las tres migraciones ordinarias se conservan. El instalador verifica el SHA-256 de cada archivo de origen en UTF-8 normalizando únicamente CRLF a LF. Los nombres y valores están en `scripts/visitors/migrate.ts`. Reutiliza el DDL de dominio y aplica el marcador y los permisos específicos de `apps/api/visitor-migrations`. La carga crea el catálogo, sus entradas y una copia inicial protegida en una sola transacción por base. Repetirla conserva la actividad.

La web registra consultas de inventario, historia, reservas propias y acciones de sesión. El actor temporal tiene rol comercial. Los usuarios de la demostración carecen de contraseña utilizable. Las rutas de administración, credenciales, escritura de catálogo, movimiento manual, compensación y conciliación están ausentes. El rol web no puede administrar PostgreSQL, truncar tablas ni editar el libro o las auditorías.

## Ciclo de vida

- `POST /api/demo/start` con un objeto vacío y origen permitido obtiene una plaza. Una cookie vigente permite continuar. La admisión y el reinicio limitan las solicitudes a 10 por minuto y dirección. El límite general es de 180 por minuto en cada proceso. La capacidad agotada devuelve 503 y `DEMO_FULL`.
- La cookie opaca `inventory_visit` es HttpOnly y SameSite Strict. Solo se conserva su huella en PostgreSQL. `GET /api/session` proporciona el actor, el token CSRF y la caducidad. La web vuelve a consultar la sesión al recargar. El servidor localiza la plaza por la cookie y comprueba la sesión tras adquirir el bloqueo compartido. El identificador de actor enviado por la interfaz sirve para rechazar una vista obsoleta.
- Cada operación conserva un único cliente desde la autorización hasta el cierre de la transacción. Las reservas reutilizan las reglas de propiedad, idempotencia, bloqueo ordenado y terminales. La interfaz mantiene clave y cuerpo por actor y operación ante fallos de red.
- `POST /api/demo/reset` restaura el ejemplo y renueva actor, cookie y CSRF. `POST /api/logout` finaliza la visita. Las escrituras autenticadas requieren origen exacto y CSRF. Las intenciones de la visita anterior se retiran al cambiar de actor o terminar.
- La caducidad se comprueba por reloj de PostgreSQL. La recogida se ejecuta al arrancar, cada 30 segundos y al solicitar una plaza. Tras una interrupción, la sesión sigue siendo válida hasta su vencimiento.
- La función de restauración verifica finalidad, instalación, OID, base, propietarios y rol. Toma el bloqueo exclusivo de la plaza, comprueba la transición solicitada y sustituye únicamente las tablas efímeras enumeradas. La liberación y la recuperación del catálogo son atómicas. Un fallo revierte la operación. Una petición antigua que espere al reinicio deberá autenticarse de nuevo.

### Restauración operativa

La acción habitual es **Reiniciar demostración**. Para recuperar una plaza desde consola, el propietario debe indicar su nombre exacto. Esta operación finaliza cualquier visita activa en la plaza elegida. El ejemplo afecta solo a la primera.

~~~powershell
npm run demo:restore -- inventory_demo_a
~~~

## Comprobaciones del 19 de diciembre de 2026

La preparación de pruebas solo admite las bases del perfil `trial`. Las pruebas restauran esas plazas y conservan los resultados separados de la aceptación histórica.

~~~powershell
npm run demo:test:prepare
npm run test:demo
npm run demo:test:check
~~~

| Comprobación | Resultado |
| --- | --- |
| `npm run typecheck`, `npm run lint`, `npm run build` | Tipos y lint correctos. API y React compiladas con LF |
| `npm test -- --outputFile.json=.local/visitors/unit.json` | 47 pruebas correctas, incluidas configuración e intenciones |
| `npm run test:demo` | 9 escenarios correctos con Fastify y PostgreSQL real |
| `npm run test:integration -- tests/integration/ordinary.test.ts --outputFile.json=.local/visitors/ordinary.json` | Regresión ordinaria correcta en esquema de pruebas aislado. Tres roles, permisos, movimiento, reserva, confirmación, conciliación y cierre |
| Arranque simultáneo en 3000 y 3100 | Acceso del equipo con credenciales y acceso temporal sin ellas. Inventario protegido con 401 sin sesión en ambos |
| Dos instancias, tres solicitudes de plaza | Dos sesiones distintas, tercera rechazada. Una misma clave en ambas visitas produce operaciones independientes. Las referencias ajenas devuelven 404 |
| Reservas de 3 sobre 10 | Reserva 10/3/7, confirmación 7/0/7 y cancelación independiente 10/0/10. Repetir la confirmación conserva una única salida |
| Cantidades y concurrencia | 11 sobre 10 rechazadas. Fallo multilínea sin retención. Dos reservas simultáneas de 7 sobre 10 dan 201 y 409 |
| Accesos | Denegados origen ajeno, CSRF incorrecto, rol alterado, rutas administrativas y restauración general por el rol web. El exceso de solicitudes devuelve 429 |
| Caducidad y reinicio | Sesión de 60 s rechazada al segundo 61. Dos plazas libres tras la recogida. Cookie anterior inválida tras reinicio y reutilización sin reservas previas |
| Interrupción del proceso de pruebas | La sesión recupera la reserva y su misma respuesta idempotente. Quedan 7 disponibles |
| Interfaz React compilada con API real | Acceso por Tab y Enter, carga, error y corrección de cantidad, recarga tras respuesta perdida, reintento con la misma clave y cuerpo, detalle, confirmación, reinicio y cierre. La cancelación de dos líneas recupera 10/0/10 y 2/0/2 |
| Adaptación de interfaz | Reglas de presentación de acceso y catálogo comprobadas en un DOM de prueba a 1280, 768 y 375 px. La comprobación de diálogos abarca las opciones y sus efectos |
| `npm run demo:background` y `npm run demo:stop` | Arranque, parada verificada y nuevo arranque en el puerto 3100 |
| `npm run demo:restore -- inventory_demo_a`, `npm run demo:check` y `npm run demo:test:check` | Restauración por nombre en la primera plaza. Seis productos y cero diferencias en cada una de las cuatro bases |
| `npm run db:reconcile` y comparación antes y después | 13 productos conciliados en desarrollo. OID y contenido de las tablas del esquema ordinario sin cambios en desarrollo, pruebas e instalación. La regresión añade su propio esquema de pruebas |
| `npm run review` y `git diff --check` | Revisión de fuentes y espacios correcta. Los cuatro recibos originales conservan sus bytes |

### Ensayos corregidos

El primer arranque restringido de PostgreSQL falló con el código 87 de Windows. El proceso portable pudo recuperar el cierre anterior y se comprobaron las identidades antes de probar. La primera restauración fue rechazada por la referencia de la auditoría de accesos a los usuarios. La restauración exige ahora esa auditoría vacía y la incluye explícitamente, manteniendo las claves externas. La verificación de interfaz se ajustó para esperar al catálogo cargado y al formulario disponible tras un rechazo. Estos ensayos quedan separados de los resultados finales.

### Pendiente y límites

Quedan pendientes la revisión visual en dispositivos reales, el foco nativo de los diálogos y la interacción completa por teclado en una ventana autorizada. En esta revisión se ejecutó una regresión ordinaria específica. La batería histórica completa y la instalación limpia no se repitieron. La [matriz de aceptación](ACCEPTANCE.md), los recibos y el [acta de cierre](CLOSURE.md) mantienen su alcance original.

Solo se ha comprobado el entorno local de Windows. Para publicar hacen falta infraestructura y PostgreSQL privados de demostración, un aprovisionamiento adaptado al entorno de destino con controles equivalentes, HTTPS real, origen y proxy verificados, custodia y rotación de secretos, límites compartidos entre instancias, supervisión de plazas, pruebas de carga y una política de retención y recuperación. El proceso en primer plano usa Node y rutas relativas. El arranque del clúster portable y el control en segundo plano están ligados a Windows. Linux y el despliegue público quedan sin validar.
