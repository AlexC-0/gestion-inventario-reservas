import { access,mkdir,writeFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { createPool } from '../apps/api/src/db.js';
import { required } from '../apps/api/src/config.js';
import { inspectUrl } from './migration.js';
const raw=required('MIGRATION_DATABASE_URL');inspectUrl(raw,'p12_dev');
const run=process.argv.find(arg=>arg.startsWith('--run='))?.slice(6);
if(run&&!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/.test(run))throw new Error('Identificador de observación inválido');
const folder='.local/evidence/demonstration'+(run?'/demos/'+run:''),release=folder+'/loading-release';
try{await access(release);throw new Error('El marcador ya existe; se conserva el ensayo anterior.');}catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;}
const pool=createPool(raw,'p12-demo-loading'),client=await pool.connect();
const started=new Date().toISOString();
try{
 const identity=(await client.query('SELECT current_database() AS database,current_user AS actor,project,purpose FROM p12.resource_identity')).rows;
 if(identity.length!==1||identity[0].database!=='p12_dev'||identity[0].actor!=='p12_migrator'||identity[0].project!=='P12'||identity[0].purpose!=='development')throw new Error('Destino de observación no reconocido');
 await client.query('BEGIN');await client.query("SET LOCAL idle_in_transaction_session_timeout='30s'");
 await client.query('LOCK TABLE p12.products IN ACCESS EXCLUSIVE MODE');
 console.log('Lectura del catálogo retenida temporalmente; no se modifican filas.');
 const deadline=Date.now()+25000;let released=false;
 while(Date.now()<deadline){
  try{await access(release);released=true;break;}catch{/* Espera acotada de una señal local de prueba. */}
  await delay(25);
 }
 if(!released)throw new Error('No llegó la señal de liberación; se revierte el bloqueo.');
 await mkdir(folder,{recursive:true});
 await writeFile(folder+'/loading-gate.json',JSON.stringify({started,released:new Date().toISOString(),database:'p12_dev',rowsChanged:0,method:'native PostgreSQL table lock for UI loading observation'},null,2)+'\n');
}finally{try{await client.query('ROLLBACK');}finally{client.release();await pool.end();}}
