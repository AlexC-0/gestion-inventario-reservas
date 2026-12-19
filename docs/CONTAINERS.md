# Demostración de inventario y reservas en Linux

Docker Compose construye y ejecuta la demostración en una instalación independiente. Se necesitan Docker con motor Linux, Compose v2 o posterior con soporte para `up --wait` y Node.js 24 para generar los secretos. La web local usa el puerto 3200 y las pruebas de persistencia usan el 3201. Ejecuta los comandos desde la raíz del repositorio. La construcción descarga las imágenes base y dependencias fijadas. La ejecución usa los recursos locales.

## Arquitectura

| Servicio | Función y acceso |
| --- | --- |
| `database` | PostgreSQL 18.7. Red interna, sin puerto publicado. Acceso de aprovisionamiento y marcador de instalación |
| `prepare` | Verifica el destino, aplica el esquema y carga el catálogo de ambas plazas. Recibe las credenciales separadas de aprovisionamiento, propietario y ejecución. Termina con código 0 antes de que arranque la web |
| `web` | Una instancia de Fastify sirve la API y React compilado en el mismo origen. Usuario `node`, sistema de archivos de solo lectura y solo la credencial de ejecución y el marcador |
| `tests` | Servicio puntual del proyecto de pruebas. Utiliza sus dos plazas y un PostgreSQL efímero propio para la regresión del acceso ordinario |

La configuración local publica la web en `127.0.0.1:3200`. La prueba usa `127.0.0.1:3201` y un proyecto, red interna, volumen y secretos propios. Windows conserva sus puertos 3000 y 3100. Las cookies son independientes aunque compartan el dominio local.

Cada clúster mantiene su volumen en `/var/lib/postgresql`, el punto de montaje de PostgreSQL 18. El subdirectorio de datos es `/var/lib/postgresql/18/docker`. El aprovisionamiento verifica el clúster, el directorio, el rol, la finalidad y el marcador. La aplicación y la función SQL de restauración comprueban el destino privado y su marcador. Las comprobaciones de propietario, OID, privilegios e identidad de cada plaza delimitan las operaciones. Las tres migraciones ordinarias conservan sus bytes y sus comprobaciones de integridad.

## Configuración privada y arranque

Genera credenciales aleatorias exclusivas en `.local/containers`. El comando valida y conserva un conjunto existente. En Linux, los directorios de cada instalación son privados y los archivos montados son de solo lectura. Conserva una copia privada conjunta de los secretos y su identidad.

~~~sh
node containers/configure.mjs
~~~

Construcción con Node.js 24.13.0, npm 11.6.2 y el archivo de bloqueo. Las imágenes base están fijadas por versión y digest.

~~~sh
docker compose --env-file containers/local.env.example build
~~~

Primera ejecución, arranque posterior o reanudación. Compose espera la sonda TCP de PostgreSQL, la terminación de la preparación y la disponibilidad de la web. El catálogo inicial solo se inserta en bases propias sin inicializar. Una nueva ejecución de la preparación conserva la actividad.

~~~sh
docker compose --env-file containers/local.env.example up -d --wait --wait-timeout 120
~~~

Abre http://127.0.0.1:3200 para explorar la demostración. La sonda verifica ambas plazas.

~~~sh
curl -fsS http://127.0.0.1:3200/api/health
~~~

Conciliación de ambas bases. Debe devolver seis productos y cero diferencias por plaza.

~~~sh
docker compose --env-file containers/local.env.example run --rm --no-deps prepare check demo
~~~

Parada con conservación del volumen y los secretos. Las sesiones vigentes se recuperan al reanudar y las caducadas se liberan.

~~~sh
docker compose --env-file containers/local.env.example stop
~~~

## Diagnóstico y recuperación

Consulta el estado y los últimos registros. Si falla la preparación, comprueba los puertos, las rutas de los secretos, la disponibilidad de PostgreSQL y la correspondencia del volumen con su identidad. Ante un rechazo de identidad, conserva el volumen y recupera la configuración original. Mantén juntos el respaldo del volumen y sus secretos.

~~~sh
docker compose --env-file containers/local.env.example ps --all
~~~

~~~sh
docker compose --env-file containers/local.env.example logs --tail 80 database prepare web
~~~

Para recuperar un proceso web interrumpido, vuelve a ejecutar el comando de arranque. La preparación es repetible. Si una actualización obliga a recrear los contenedores, conserva el nombre del proyecto y su volumen. Las reposiciones de catálogo por caducidad, reinicio de visita y cierre se limitan a una plaza.

## Pruebas independientes

Los siguientes comandos usan únicamente el proyecto de pruebas. Ejecuta las pruebas de integración y persistencia en secuencia porque ambas usan las mismas plazas de pruebas.

~~~sh
docker compose --env-file containers/trial.env --profile test build
~~~

~~~sh
docker compose --env-file containers/trial.env up -d --wait --wait-timeout 120
~~~

~~~sh
docker compose --env-file containers/trial.env --profile test run --rm --no-deps tests
~~~

~~~sh
node containers/persistence.mjs
~~~

~~~sh
docker compose --env-file containers/trial.env stop
~~~

## Configuración de alojamiento

`containers/production.env.example` fija el origen `https://inventario.alexcobian.com`. El modo de producción exige HTTPS para el origen público y activa la cookie Secure. El enlace HTTP de Fastify queda en el puerto local 3200. El proxy inverso del equipo debe terminar TLS, conservar el origen de la solicitud y enviar la web y la API al mismo enlace local. Fastify conserva su política predeterminada de direcciones de proxy. Al usar un proxy, varios visitantes pueden compartir el límite por dirección visto por la aplicación. Comprueba los límites en el proxy y con tráfico representativo antes de publicar.

Para el futuro alojamiento quedan pendientes el servidor de destino, el proxy y su TLS, la resolución pública, la supervisión, la custodia y rotación de credenciales, la verificación de una restauración desde copia y las comprobaciones desde el origen público. El diseño mantiene dos plazas y una instancia de aplicación. La validación local y su alcance constan en [Estado](STATUS.md).
