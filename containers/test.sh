#!/bin/sh
set -eu
[ "$VISITOR_PLATFORM" = compose ] && [ "$VISITOR_MODE" = trial ] && [ "$NODE_ENV" = test ] || exit 1
umask 077
npm run demo:test:check

# El contenido de la imagen se revisa como archivos nuevos en un directorio efímero.
git init -q
# Vite selecciona la compilación optimizada si no hereda el modo de las pruebas.
unset NODE_ENV
npm run verify
npm run test:demo
npm run demo:test:check

# La regresión ordinaria requiere su propio servidor local y su identidad habitual.
npm run local:configure
node --env-file=.env -e "require('node:fs').writeFileSync('/tmp/initial',process.env.P12_BOOTSTRAP_PASSWORD)"
initdb -D /tmp/ordinary -U p12_bootstrap --auth=scram-sha-256 --pwfile=/tmp/initial --locale=C --encoding=UTF8 >/dev/null
pg_ctl -D /tmp/ordinary -l /tmp/ordinary.log -o "-h 127.0.0.1 -p 55432 -k /tmp" -w start
trap 'pg_ctl -D /tmp/ordinary -m fast -w stop' EXIT
npm run db:bootstrap
npm run db:test:prepare
npm run test:integration -- tests/integration/ordinary.test.ts
