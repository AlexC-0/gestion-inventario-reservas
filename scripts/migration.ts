import { runner } from 'node-pg-migrate';
import { resolve } from 'node:path';
import pg from 'pg';
export const allowedNames=['p12_dev','p12_test','p12_clean'];
export function inspectUrl(raw:string,expected?:string) {
  const url=new URL(raw), database=decodeURIComponent(url.pathname.slice(1));
  if(!['127.0.0.1','localhost'].includes(url.hostname)||url.port!=='55432'||!allowedNames.includes(database)||expected && database!==expected)
    throw new Error('Destino de inventario no reconocido');
  return {url,database};
}
export async function migrate(raw:string,expected?:string) {
  const {database}=inspectUrl(raw,expected);
  const client=new pg.Client({connectionString:raw});
  await client.connect();
  try {
    const id=(await client.query('SELECT current_database() AS database,current_user AS actor')).rows[0];
    if(id.database!==database||id.actor!=='p12_migrator') throw new Error('Identidad de migración incorrecta');
  } finally {await client.end();}
  const applied=await runner({databaseUrl:raw,dir:resolve('apps/api/migrations'),direction:'up',migrationsTable:'pgmigrations',singleTransaction:true,log:()=>{}});
  console.log('Migraciones '+database+': '+applied.length+' aplicadas.');
}
