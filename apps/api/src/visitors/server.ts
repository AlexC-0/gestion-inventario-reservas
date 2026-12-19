import { readVisitorConfig, visitorPools } from './config.js';
import { buildVisitors } from './app.js';

const config=readVisitorConfig('demo');
const pools=visitorPools(config);
for(const pool of pools) pool.on('error',()=>console.error('Conexión de demostración interrumpida.'));
let app:Awaited<ReturnType<typeof buildVisitors>>|undefined;
async function stop() {
  await app?.close();
  await Promise.all(pools.map(pool=>pool.end()));
}
try {
  app=await buildVisitors(config,pools);
  await app.listen({host:'127.0.0.1',port:config.port});
  console.log('Inventario y reservas · Demostración disponible en '+config.origin);
  process.once('SIGINT',()=>void stop());
  process.once('SIGTERM',()=>void stop());
} catch {
  console.error('Demostración no disponible. Comprueba los recursos, la configuración y el puerto.');
  await stop();
  process.exitCode=1;
}
