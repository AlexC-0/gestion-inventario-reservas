import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { hashPassword } from '../apps/api/src/auth/password.js';
import { createProductWithInitialMovement, recordMovement } from '../apps/api/src/inventory/service.js';
import { transaction } from '../apps/api/src/db.js';
import { required } from '../apps/api/src/config.js';
import { movementFingerprint,type MovementInput } from '../apps/api/src/inventory/rules.js';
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
  // Resolver el catálogo completo antes de crear productos o registrar entradas.
  const plans=[];
  for(const item of catalog){
    const input:MovementInput={type:'IN',quantity:item.quantity,reason:'Entrada inicial ficticia de demostración'};
    const products=(await runtimePool.query<{id:string;sku:string}>('SELECT id,sku FROM p12.products WHERE sku=ANY($1::text[])',[[item.sku,item.legacySku]])).rows;
    const operations=(await runtimePool.query(`SELECT o.id,o.key,o.fingerprint,o.response,
      m.id AS movement_id,m.product_id,m.actor_id,m.type,m.quantity::int,m.delta::int,m.reason,m.origin
      FROM p12.operations o LEFT JOIN p12.movements m ON m.operation_id=o.id
      WHERE o.actor_id=$1 AND o.key=ANY($2::text[])`,[actor.id,[item.sku,item.legacySku].map(sku=>'seed:v1:'+sku)])).rows;
    const fail=()=>new Error('Identidad de demostración no resoluble para '+item.sku+'; no se registran entradas.');
    if(operations.length===0){
      if(products.length)throw fail();
      plans.push({item,input,product:undefined,key:'seed:v1:'+item.sku});
      continue;
    }
    if(operations.length!==1)throw fail();
    const operation=operations[0],product=products.find(product=>product.id===operation.product_id);
    const response=operation.response;
    if(!product||operation.key!=='seed:v1:'+product.sku||operation.actor_id!==actor.id||operation.origin!=='MANUAL'
      ||operation.type!==input.type||operation.quantity!==input.quantity||operation.delta!==input.quantity||operation.reason!==input.reason
      ||operation.fingerprint!==movementFingerprint(product.id,input)
      ||!response||response.id!==operation.movement_id||response.operationId!==operation.id||response.productId!==product.id
      ||response.type!==input.type||response.quantity!==input.quantity||response.reason!==input.reason)throw fail();
    plans.push({item,input,product,key:operation.key as string});
  }
  for(const plan of plans){
    if(plan.product)await recordMovement(runtimePool,actor.id,plan.product.id,plan.key,plan.input);
    else await createProductWithInitialMovement(runtimePool,actor.id,{sku:plan.item.sku,name:plan.item.name,reason:'Alta ficticia de demostración'},plan.key,plan.input);
  }
  console.log('Seed repetible completado; actividad y contraseñas existentes conservadas.');
}
