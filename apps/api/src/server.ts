import { verifyRuntimeIdentity } from './runtime-identity.js';
import { configFromEnv } from './config.js';
import { createPool } from './db.js';
import { buildApp } from './app.js';
const config=configFromEnv(),pool=createPool(config.databaseUrl);
const app=await buildApp(config,pool);
async function stop() { await app.close(); await pool.end(); }
process.once('SIGINT',()=>void stop());
process.once('SIGTERM',()=>void stop());
try {
  await verifyRuntimeIdentity(pool);
  await app.listen({host:process.env.HOST??'127.0.0.1',port:Number(process.env.PORT??3000)});
  console.log('Inventario y reservas disponible en el puerto '+(process.env.PORT??3000));
} catch {
  console.error('Inventario y reservas no ha podido arrancar. Comprueba PostgreSQL, configuración y puerto.');
  await stop();
  process.exitCode=1;
}
