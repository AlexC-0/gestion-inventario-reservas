import { randomUUID } from 'node:crypto';
import { readFile,readdir } from 'node:fs/promises';
import type { Pool,PoolClient } from 'pg';
import { createPool } from '../../apps/api/src/db.js';
import { required } from '../../apps/api/src/config.js';
import { guardTestDatabase } from '../../scripts/test-database.js';
import { hashPassword } from '../../apps/api/src/auth/password.js';
import { createProduct,recordMovement } from '../../apps/api/src/inventory/service.js';

// Solo cambia el espacio de nombres SQL. Todos los clientes, roles, consultas,
// transacciones y restricciones son PostgreSQL reales; los parámetros no se cambian.
function scopedPool(pool:Pool,schema:string):Pool {
 const sql=(text:string)=>text.replace(/\bp[1]2\b/g,schema);
 const client=(connection:PoolClient)=>new Proxy(connection,{get(target,key){
  if(key==='query')return (text:string,values?:unknown[])=>target.query(sql(text),values);
  const value=Reflect.get(target,key);return typeof value==='function'?value.bind(target):value;
 }});
 return new Proxy(pool,{get(target,key){
  if(key==='query')return (text:string,values?:unknown[])=>target.query(sql(text),values);
  if(key==='connect')return async()=>client(await target.connect());
  const value=Reflect.get(target,key);return typeof value==='function'?value.bind(target):value;
 }});
}
export async function makeSeedFixture(){
 const raw=required('TEST_DATABASE_URL'),ownerRaw=required('TEST_MIGRATION_DATABASE_URL');
 const runtimeBase=createPool(raw,'inventory-seed-fixture'),ownerBase=createPool(ownerRaw,'inventory-seed-fixture-owner');
 const schema='seed_fixture_'+randomUUID().replaceAll('-','');
 try{
  await guardTestDatabase(runtimeBase,raw);await guardTestDatabase(ownerBase,ownerRaw);
  const identity=(await ownerBase.query('SELECT current_user AS actor')).rows[0];
  if(identity.actor!=='p12_migrator')throw new Error('Propietario de fixture incorrecto');
  const owner=scopedPool(ownerBase,schema),runtime=scopedPool(runtimeBase,schema);
  for(const name of (await readdir('apps/api/migrations')).filter(name=>name.endsWith('.sql')).sort()){
   const up=(await readFile('apps/api/migrations/'+name,'utf8')).split('-- Down Migration')[0]!;
   // El fixture no cambia permisos de ningún esquema anterior.
   await owner.query(up.replace('REVOKE ALL ON SCHEMA public FROM PUBLIC;',''));
  }
  return {owner,runtime,schema,close:async()=>{await runtimeBase.end();await ownerBase.end();}};
 }catch(error){await runtimeBase.end();await ownerBase.end();throw error;}
}
export async function seedAccounts(fixture:Awaited<ReturnType<typeof makeSeedFixture>>){
 for(const [username,role,key] of [['operaciones','OPERATIONS','DEMO_OPERATIONS_PASSWORD'],['comercial','SALES','DEMO_SALES_PASSWORD'],['administracion','ADMIN','DEMO_ADMIN_PASSWORD']]){
  await fixture.owner.query('INSERT INTO p12.users(id,username,display_name,role,password_hash) VALUES($1,$2,$2,$3,$4)',[randomUUID(),username,role,await hashPassword(required(key!))]);
 }
 return (await fixture.runtime.query("SELECT id FROM p12.users WHERE username='operaciones'")).rows[0].id as string;
}
export async function historicalSeed(fixture:Awaited<ReturnType<typeof makeSeedFixture>>){
 const actor=await seedAccounts(fixture);
 for(const [sku,name,quantity] of [['P12-DEMO-001','Cuaderno de almacén',20],['P12-DEMO-002','Caja organizadora',10]] as const){
  const product=await createProduct(fixture.runtime,actor,{sku,name,reason:'Alta ficticia de demostración'});
  await recordMovement(fixture.runtime,actor,product.id,'seed:v1:'+sku,{type:'IN',quantity,reason:'Entrada inicial ficticia de demostración'});
 }
 return actor;
}
