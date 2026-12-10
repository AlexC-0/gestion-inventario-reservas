import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { hashPassword } from '../apps/api/src/auth/password.js';
import { createProduct, recordMovement } from '../apps/api/src/inventory/service.js';
import { transaction } from '../apps/api/src/db.js';
import { required } from '../apps/api/src/config.js';
export async function seed(migrationPool:Pool,runtimePool:Pool) {
  const accounts=[
    {username:'operaciones',name:'Operaciones Demo',role:'OPERATIONS',key:'DEMO_OPERATIONS_PASSWORD'},
    {username:'comercial',name:'Comercial Demo',role:'SALES',key:'DEMO_SALES_PASSWORD'},
    {username:'administracion',name:'Administración Demo',role:'ADMIN',key:'DEMO_ADMIN_PASSWORD'},
  ];
  for(const account of accounts) {
    const password=required(account.key);
    if(password.length<16||password==='replace_local') throw new Error('Configura contraseñas locales de al menos 16 caracteres');
    const hash=await hashPassword(password);
    await transaction(migrationPool,async client=>{
      await client.query('INSERT INTO p12.users(id,username,display_name,role,password_hash) VALUES($1,$2,$3,$4,$5) ON CONFLICT(username) DO NOTHING',
        [randomUUID(),account.username,account.name,account.role,hash]);
    });
  }
  const actor=(await runtimePool.query("SELECT id,role,active FROM p12.users WHERE username='operaciones'")).rows[0];
  if(!actor.active||actor.role!=='OPERATIONS') throw new Error('Cuenta de seed inactiva o modificada; no se sustituye');
  const catalog=[
    {sku:'ALM-CUADERNO-001',legacySku:'P12-DEMO-001',name:'Cuaderno de almacén',quantity:20},
    {sku:'ALM-CAJA-001',legacySku:'P12-DEMO-002',name:'Caja organizadora',quantity:10},
  ];
  for(const item of catalog) {
    // Los alias existentes conservan SKU, datos del usuario y clave de entrada inicial.
    let product=(await runtimePool.query('SELECT id,sku FROM p12.products WHERE sku=ANY($1::text[]) ORDER BY (sku=$2) DESC',[ [item.legacySku,item.sku],item.legacySku])).rows[0];
    if(!product) product=await createProduct(runtimePool,actor.id,{sku:item.sku,name:item.name,reason:'Alta ficticia de demostración'});
    const sku=product.sku,quantity=item.quantity;
    await recordMovement(runtimePool,actor.id,product.id,'seed:v1:'+sku,{type:'IN',quantity,reason:'Entrada inicial ficticia de demostración'});
  }
  console.log('Seed repetible completado; actividad y contraseñas existentes conservadas.');
}
