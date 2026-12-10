import { afterAll,beforeAll,describe,expect,it } from 'vitest';
import { createHash } from 'node:crypto';
import { mkdir,writeFile } from 'node:fs/promises';
import type { Pool } from 'pg';
import { createPool } from '../../apps/api/src/db.js';
import { required } from '../../apps/api/src/config.js';
import { guardTestDatabase } from '../../scripts/test-database.js';
import { seed } from '../../scripts/seed-data.js';
import { createProduct,editProduct,recordMovement } from '../../apps/api/src/inventory/service.js';
import { makeSeedFixture,historicalSeed,seedAccounts } from './seed-fixtures.js';
const raw=required('TEST_DATABASE_URL'),ownerRaw=required('TEST_MIGRATION_DATABASE_URL');
const runtime=createPool(raw,'inventory-seed-test'),owner=createPool(ownerRaw,'inventory-seed-owner');
beforeAll(async()=>{await guardTestDatabase(runtime,raw);await guardTestDatabase(owner,ownerRaw);});
afterAll(async()=>{await runtime.end();await owner.end();});
async function snapshot(pool:Pool=owner,schema='p12'){
 const tables=(await pool.query('SELECT tablename FROM pg_tables WHERE schemaname=$1 ORDER BY tablename',[schema])).rows;
 const result:Record<string,{count:number;sha256:string}>={};
 for(const {tablename} of tables){
  if(!/^[a-z_]+$/.test(tablename))throw new Error('Tabla no reconocida');
  const rows=(await pool.query('SELECT to_jsonb(t) AS row FROM '+schema+'.'+tablename+' t ORDER BY to_jsonb(t)::text')).rows;
  result[tablename]={count:rows.length,sha256:createHash('sha256').update(JSON.stringify(rows)).digest('hex')};
 }
 return result;
}
describe('Compatibilidad del catálogo de demostración',()=>{
 it('repite el seed sin modificar productos, credenciales, libro, claves ni saldos existentes',async()=>{
  const before=await snapshot();
  const products=(await runtime.query("SELECT id,sku,name FROM p12.products WHERE sku IN ('P12-DEMO-001','P12-DEMO-002','ALM-CUADERNO-001','ALM-CAJA-001') ORDER BY sku")).rows;
  expect(products).toHaveLength(2);
  await seed(owner,runtime);
  expect(await snapshot()).toEqual(before);
  expect((await runtime.query("SELECT id,sku,name FROM p12.products WHERE sku IN ('P12-DEMO-001','P12-DEMO-002','ALM-CUADERNO-001','ALM-CAJA-001') ORDER BY sku")).rows).toEqual(products);
 });
 it('inicializa una base nueva y repite sin cambios',async()=>{
  const f=await makeSeedFixture();
  try{
   await seed(f.owner,f.runtime);
   expect((await f.runtime.query('SELECT sku,physical::int FROM p12.products JOIN p12.stock ON product_id=id ORDER BY sku')).rows).toEqual([{sku:'ALM-CAJA-001',physical:10},{sku:'ALM-CUADERNO-001',physical:20}]);
   const before=await snapshot(f.owner,f.schema);await seed(f.owner,f.runtime);
   expect(await snapshot(f.owner,f.schema)).toEqual(before);
  }finally{await f.close();}
 });
 it('repite una instalación histórica sin cambiar sus claves',async()=>{
  const f=await makeSeedFixture();
  try{await historicalSeed(f);const before=await snapshot(f.owner,f.schema);await seed(f.owner,f.runtime);expect(await snapshot(f.owner,f.schema)).toEqual(before);}
  finally{await f.close();}
 });
 for(const historical of [false,true])it('conserva ambos productos al coexistir alias: '+(historical?'entrada histórica':'entrada funcional'),async()=>{
  const f=await makeSeedFixture();
  try{
   if(historical)await historicalSeed(f);else await seed(f.owner,f.runtime);
   const actor=(await f.runtime.query("SELECT id FROM p12.users WHERE username='operaciones'")).rows[0].id as string;
   const initial=(await f.runtime.query('SELECT id FROM p12.products WHERE sku=$1',[historical?'P12-DEMO-002':'ALM-CAJA-001'])).rows[0];
   await editProduct(f.runtime,actor,initial.id,{name:'Caja de repuestos del equipo',active:true,reason:'Nombre mantenido por el usuario'});
   const manual=await createProduct(f.runtime,actor,{sku:historical?'ALM-CAJA-001':'P12-DEMO-002',name:'Caja organizadora',reason:'Alta manual independiente'});
   if(historical)await editProduct(f.runtime,actor,manual.id,{name:manual.name,active:false,reason:'Producto manual sin existencias'});
   const state=async()=>({
    products:(await f.runtime.query('SELECT p.id,p.sku,p.name,p.active,s.physical::int,s.reserved::int FROM p12.products p JOIN p12.stock s ON s.product_id=p.id WHERE p.id=ANY($1::uuid[]) ORDER BY p.id',[[initial.id,manual.id]])).rows,
    movements:(await f.runtime.query('SELECT count(*)::int AS n FROM p12.movements')).rows[0].n as number,
    operations:(await f.runtime.query('SELECT count(*)::int AS n FROM p12.operations')).rows[0].n as number,
   });
   const before=await state(),allBefore=await snapshot(f.owner,f.schema);
   await seed(f.owner,f.runtime);
   const after=await state();
   expect(after).toEqual(before);expect(await snapshot(f.owner,f.schema)).toEqual(allBefore);
   expect(after.products.find(p=>p.id===initial.id)?.physical).toBe(10);
   expect(after.products.find(p=>p.id===manual.id)?.physical).toBe(0);
   await mkdir('.local/evidence/seed',{recursive:true});
   await writeFile('.local/evidence/seed/'+(historical?'historical':'functional')+'-coexistence.json',JSON.stringify({schema:f.schema,before,after,allTablesUnchanged:true},null,2)+'\n');
  }finally{await f.close();}
 });
 it('rechaza alias sin operación inicial antes de cualquier movimiento',async()=>{
  const f=await makeSeedFixture();
  try{
   const actor=await seedAccounts(f);
   for(const sku of ['ALM-CAJA-001','P12-DEMO-002'])await createProduct(f.runtime,actor,{sku,name:'Caja organizadora',reason:'Alta manual'});
   await expect(seed(f.owner,f.runtime)).rejects.toThrow('Identidad de demostración no resoluble');
   expect((await f.runtime.query('SELECT count(*)::int AS n FROM p12.movements')).rows[0].n).toBe(0);
   expect((await f.runtime.query('SELECT count(*)::int AS n FROM p12.operations')).rows[0].n).toBe(0);
  }finally{await f.close();}
 });
 it('rechaza dos entradas iniciales persistidas y conserva su historia',async()=>{
  const f=await makeSeedFixture();
  try{
   const actor=await historicalSeed(f);
   const manual=await createProduct(f.runtime,actor,{sku:'ALM-CAJA-001',name:'Caja manual',reason:'Alta manual'});
   await recordMovement(f.runtime,actor,manual.id,'seed:v1:ALM-CAJA-001',{type:'IN',quantity:10,reason:'Entrada inicial ficticia de demostración'});
   const before=await snapshot(f.owner,f.schema);
   await expect(seed(f.owner,f.runtime)).rejects.toThrow('Identidad de demostración no resoluble');
   expect(await snapshot(f.owner,f.schema)).toEqual(before);
  }finally{await f.close();}
 });
 it('rechaza una clave inicial que pertenece a otro producto',async()=>{
  const f=await makeSeedFixture();
  try{
   const actor=await seedAccounts(f);
   await createProduct(f.runtime,actor,{sku:'ALM-CAJA-001',name:'Caja manual',reason:'Alta manual'});
   const other=await createProduct(f.runtime,actor,{sku:'ALM-REPUESTO-001',name:'Repuesto manual',reason:'Alta manual'});
   await recordMovement(f.runtime,actor,other.id,'seed:v1:ALM-CAJA-001',{type:'IN',quantity:10,reason:'Entrada inicial ficticia de demostración'});
   const before=await snapshot(f.owner,f.schema);
   await expect(seed(f.owner,f.runtime)).rejects.toThrow('Identidad de demostración no resoluble');
   expect(await snapshot(f.owner,f.schema)).toEqual(before);
  }finally{await f.close();}
 });
 it('revierte toda el alta si falla la primera entrada y permite completar el catálogo al reintentar',async()=>{
  const f=await makeSeedFixture();
  try{
   await seedAccounts(f);
   const state=async()=>({
    products:(await f.runtime.query('SELECT p.id,p.sku,s.physical::int FROM p12.products p JOIN p12.stock s ON s.product_id=p.id ORDER BY p.sku')).rows,
    tables:await snapshot(f.owner,f.schema),
   });
   await f.owner.query(`CREATE FUNCTION p12.seed_initial_failure() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
     IF EXISTS(SELECT 1 FROM p12.products WHERE id=NEW.product_id AND sku='ALM-CAJA-001') THEN
      IF NOT EXISTS(SELECT 1 FROM p12.stock WHERE product_id=NEW.product_id)
       OR NOT EXISTS(SELECT 1 FROM p12.catalog_audit WHERE product_id=NEW.product_id)
       OR NOT EXISTS(SELECT 1 FROM p12.operations WHERE id=NEW.operation_id AND response IS NULL)
       THEN RAISE EXCEPTION 'fixture preparation incorrect'; END IF;
      RAISE EXCEPTION 'controlled initial movement failure';
     END IF;
     RETURN NEW;
    END; $$`);
   let failed;
   try{
    await f.owner.query('CREATE TRIGGER seed_initial_failure BEFORE INSERT ON p12.movements FOR EACH ROW EXECUTE FUNCTION p12.seed_initial_failure()');
    await expect(seed(f.owner,f.runtime)).rejects.toThrow('controlled initial movement failure');
    failed=await state();
   }finally{
    await f.owner.query('DROP TRIGGER IF EXISTS seed_initial_failure ON p12.movements');
    await f.owner.query('DROP FUNCTION p12.seed_initial_failure()');
   }
   await mkdir('.local/evidence/seed',{recursive:true});
   await writeFile('.local/evidence/seed/atomic-initialization.json',JSON.stringify({schema:f.schema,failed},null,2)+'\n');
   expect(failed.products.map(p=>({sku:p.sku,physical:p.physical}))).toEqual([{sku:'ALM-CUADERNO-001',physical:20}]);
   for(const table of ['products','stock','catalog_audit','movements','operations'])expect(failed.tables[table]?.count).toBe(1);
   await seed(f.owner,f.runtime);
   const completed=await state();
   expect(completed.products.map(p=>({sku:p.sku,physical:p.physical}))).toEqual([{sku:'ALM-CAJA-001',physical:10},{sku:'ALM-CUADERNO-001',physical:20}]);
   for(const table of ['products','stock','catalog_audit','movements','operations'])expect(completed.tables[table]?.count).toBe(2);
   await seed(f.owner,f.runtime);
   const repeated=await state();expect(repeated).toEqual(completed);
   await writeFile('.local/evidence/seed/atomic-initialization.json',JSON.stringify({schema:f.schema,failed,completed,repeated},null,2)+'\n');
  }finally{await f.close();}
 });
 it('rechaza una clave histórica vinculada al ID de la caja funcional',async()=>{
  const f=await makeSeedFixture();
  try{
   const actor=await seedAccounts(f);
   const box=await createProduct(f.runtime,actor,{sku:'ALM-CAJA-001',name:'Caja funcional',reason:'Alta manual'});
   await createProduct(f.runtime,actor,{sku:'P12-DEMO-002',name:'Caja histórica manual',reason:'Alta manual'});
   await recordMovement(f.runtime,actor,box.id,'seed:v1:P12-DEMO-002',{type:'IN',quantity:10,reason:'Entrada inicial ficticia de demostración'});
   const before=await snapshot(f.owner,f.schema);
   await expect(seed(f.owner,f.runtime)).rejects.toThrow('Identidad de demostración no resoluble');
   const after=await snapshot(f.owner,f.schema);expect(after).toEqual(before);
   await mkdir('.local/evidence/seed',{recursive:true});
   await writeFile('.local/evidence/seed/key-sku-mismatch.json',JSON.stringify({schema:f.schema,before,after,allTablesUnchanged:true},null,2)+'\n');
  }finally{await f.close();}
 });
});
