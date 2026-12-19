# Alojamiento gratuito de Inventario y reservas

La demostración usa un servicio web **Render Free** y un proyecto **Neon Free** con PostgreSQL 18. El presupuesto es **0 €**. Usa los planes gratuitos ordinarios, sin tarjeta, créditos temporales ni servicios adicionales. Render y Neon pueden suspender recursos al agotar las cuotas. La disponibilidad continua queda fuera del alcance de esta demostración.

| Servicio | Configuración |
| --- | --- |
| Render | Un servicio web Docker Free en Frankfurt. React y Fastify se sirven en el mismo origen HTTPS asignado por Render. Despliegue manual |
| Neon | Proyecto Free exclusivo, PostgreSQL 18, rama principal y endpoint directo de lectura y escritura. Dos bases independientes para las plazas |
| Preparación | Operación puntual desde un equipo local. El arranque de Render usa solo el rol web |

Render incluye 750 horas gratuitas por espacio de trabajo al mes y suspende la instancia tras 15 minutos sin tráfico. Consulta las cuotas de transferencia y compilación en el panel. Sin forma de pago, el exceso suspende servicios o bloquea nuevas construcciones según la cuota. [Render Free](https://render.com/docs/free)

Neon Free incluye 100 CU-horas al mes, 1 GB de almacenamiento y 5 GB de transferencia pública por proyecto. El cómputo entra en suspensión tras 5 minutos de inactividad. Comprueba los límites en el panel antes de configurar el proyecto. [Neon Free](https://neon.com/docs/introduction/plans)

## Preparar el proyecto y los secretos

1. Crea un proyecto Neon Free exclusivo para la demostración. Selecciona PostgreSQL 18 y la región AWS Europa Frankfurt si está disponible. Conserva la base administrativa inicial `neondb`. Mantén las opciones predeterminadas de suspensión y utiliza el endpoint directo de lectura y escritura de la rama principal. Deja sin activar las API y servicios adicionales.
2. En la raíz del repositorio instala las dependencias con Node.js 24 y npm 11.

~~~sh
npm ci
~~~

3. Genera la instalación y las dos credenciales aleatorias. El comando usa creación exclusiva en un directorio ignorado por Git.

~~~sh
node scripts/visitors/configure-hosted.mjs demo
~~~

4. Abre `.local/hosting/demo.env`. Escribe en `VISITOR_NEON_HOST` únicamente el nombre del servidor directo de Neon. En `VISITOR_ORIGIN`, indica un origen HTTPS sin barra final. Para las órdenes de preparación puede usarse el nombre inicial previsto `https://inventario-y-reservas.onrender.com`. Render usará la URL HTTPS que asigne al servicio.
5. Crea `.local/hosting/admin.env` con `VISITOR_ADMIN_USER` y `VISITOR_ADMIN_PASSWORD` del rol inicial de ese proyecto. Mantén los archivos privados, con permiso de lectura exclusivo para su usuario cuando el sistema lo permita. Ejecuta las órdenes en una terminal sin variables de otro entorno de inventario.

## Crear y preparar las dos bases

Crea los roles ordinarios por SQL. El rol del proyecto supervisa la creación de recursos en `neondb` y puede adoptar temporalmente el rol propietario para crear las dos bases. Los roles de consola tienen permisos adicionales en Neon y quedan fuera de la aplicación. PostgreSQL verifica los roles sin privilegios de administración ni membresías, aparte del acceso del propietario a sus propias bases. [Roles de Neon](https://neon.com/docs/manage/roles)

~~~sh
node --env-file=.local/hosting/demo.env --env-file=.local/hosting/admin.env --import tsx scripts/visitors/manage.ts bootstrap demo
~~~

Aplica las migraciones de inventario, el esquema de visitantes y el catálogo inicial usando la credencial de propietario. La preparación repetida conserva las reservas existentes. Comprueba después ambas plazas con la credencial de ejecución. Cada base debe presentar seis productos y cero diferencias.

~~~sh
node --env-file=.local/hosting/demo.env --import tsx scripts/visitors/manage.ts prepare demo
~~~

~~~sh
node --env-file=.local/hosting/demo.env --import tsx scripts/visitors/manage.ts check demo
~~~

El cliente valida la cadena y el nombre del certificado TLS. La verificación en PostgreSQL comprueba el identificador de endpoint anunciado por Neon como parámetro del servidor, el nombre de la base, la finalidad, la instalación, el propietario, el OID y los permisos. Una rama clonada tiene otro endpoint aunque copie los OID y datos. Si la identidad no coincide o el endpoint no anuncia el parámetro esperado, la preparación y el acceso se detienen. [Conexión segura a Neon](https://neon.com/docs/connect/connect-securely)

## Configurar Render Free

1. En un espacio de trabajo gratuito sin forma de pago, selecciona el repositorio y la rama que ya contengan `render.yaml`. Crea el servicio desde el Blueprint. Revisa antes de aplicar que contiene un único servicio web **Free**, despliegues automáticos desactivados y ninguna base, disco ni tarea adicional.
2. Introduce únicamente `VISITOR_NEON_HOST`, `VISITOR_INSTALLATION` y `VISITOR_PASSWORD` del perfil preparado. La credencial de propietario y la administrativa se mantienen fuera de Render. La imagen existente escucha en el puerto `PORT` asignado y toma el origen exacto de `RENDER_EXTERNAL_URL`.
3. Publica el candidato manualmente y usa la URL HTTPS de `onrender.com`. Comprueba la portada, `/api/health` y, una vez, `/api/ready`. La última sonda solicita una conexión a ambas bases y puede reactivar Neon. Comprueba la admisión con dos sesiones independientes, el rechazo a una tercera, una reserva con datos ficticios y la recuperación tras reanudar la instancia. [Configuración de Render](https://render.com/docs/blueprint-spec)

`/api/health` identifica el proceso de demostración sin consultar datos. La primera operación que necesita una plaza abre la conexión, con un máximo de dos conexiones por plaza y cinco segundos de retención sin uso. Las visitas vencen por reloj de PostgreSQL y el siguiente acceso a una plaza libre o caducada repone su catálogo dentro de la admisión. La aplicación conserva el origen exacto, la cookie Secure con prefijo `__Host-`, HttpOnly y SameSite Strict, y la validación CSRF. Si se pierde una respuesta al reservar, vuelve a intentar con el mismo cuerpo y la misma clave.

## Recuperación y comprobación real

Si falla la preparación, compara región, endpoint directo, versión de PostgreSQL, cuenta administradora y perfil de instalación. Si la creación de una base se interrumpe antes de marcarla, se conserva con conexiones deshabilitadas. Revisa el recurso en el panel y sus metadatos antes de intervenir. Un recurso ocupado o de otra instalación se rechaza. Si se interrumpe el aprovisionamiento después de conceder al rol administrativo la opción de adoptar al propietario, comprueba los permisos administrativos y retira esa opción al resolver la incidencia.

Para validar la suspensión real, deja de abrir el servicio, desactiva en el equipo cualquier comprobación externa programada y comprueba los estados en los paneles. Realiza una solicitud nueva después del intervalo de inactividad. El primer acceso puede tardar mientras ambos servicios vuelven a estar disponibles. Si el proveedor suspendió el proyecto por cuota, espera el restablecimiento de la cuota gratuita.

Mantén el perfil `trial` en un proyecto Neon Free aparte si necesitas validar la batería de visitantes contra Neon. Usa `node scripts/visitors/configure-hosted.mjs trial` y repite la preparación para esa finalidad. El comando de pruebas usa la credencial de propietario para restaurar exclusivamente sus dos escenarios.

~~~sh
node --env-file=.local/hosting/trial.env node_modules/vitest/vitest.mjs run --config vitest.visitors.config.ts
~~~

Las comprobaciones de adaptaciones de proveedor, suspensión real, tiempos de inicio, proxy y cuotas requieren cuentas gratuitas reales. Los resultados locales se registran en [Estado](STATUS.md).
