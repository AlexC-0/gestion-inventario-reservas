import { afterAll,beforeAll,describe,expect,it } from 'vitest';
import { createHash } from 'node:crypto';
import { createPool } from '../../apps/api/src/db.js';
import { required } from '../../apps/api/src/config.js';
import { guardTestDatabase } from '../../scripts/test-database.js';
import { seed } from '../../scripts/seed-data.js';
const raw=required('TEST_DATABASE_URL'),ownerRaw=required('TEST_MIGRATION_DATABASE_URL');
const runtime=createPool(raw,'inventory-seed-test'),owner=createPool(ownerRaw,'inventory-seed-owner');
beforeAll(async()=>{await guardTestDatabase(runtime,raw);await guardTestDatabase(owner,ownerRaw);});
afterAll(async()=>{await runtime.end();await owner.end();});
async function snapshot(){
 const tables=(await owner.query("SELECT tablename FROM pg_tables WHERE schemaname='p12' ORDER BY tablename")).rows;
 const result:Record<string,{count:number;sha256:string}>={};
 for(const {tablename} of tables){
  if(!/^[a-z_]+$/.test(tablename))throw new Error('Tabla no reconocida');
  const rows=(await owner.query('SELECT to_jsonb(t) AS row FROM p12.'+tablename+' t ORDER BY to_jsonb(t)::text')).rows;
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
});
