import { verifyRuntimeIdentity } from '../../apps/api/src/runtime-identity.js';
import { afterAll,beforeAll,describe,expect,it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { mkdir,writeFile } from 'node:fs/promises';
import type { FastifyInstance,LightMyRequestResponse } from 'fastify';
import { createPool } from '../../apps/api/src/db.js';
import { buildApp } from '../../apps/api/src/app.js';
import { required } from '../../apps/api/src/config.js';
import { guardTestDatabase } from '../../scripts/test-database.js';
import { inspectUrl } from '../../scripts/migration.js';
import { readFile } from 'node:fs/promises';
const raw=required('TEST_DATABASE_URL'),ownerRaw=required('TEST_MIGRATION_DATABASE_URL');
inspectUrl(ownerRaw,'p12_test');
const pool=createPool(raw,'p12-api-test'),owner=createPool(ownerRaw,'p12-test-owner');
const origin='http://localhost:3000';
const config={databaseUrl:raw,origins:[origin],secureCookie:false,sessionTtlSeconds:3600};
type Session={cookie:string;csrf:string};
let app:FastifyInstance,operations:Session,sales:Session,admin:Session;
const runId=randomUUID();
const observations:Record<string,unknown>={command:'npm run test:integration',database:'p12_test',node:process.version,platform:process.platform,runId,scenarios:{}};
const scenarios=observations.scenarios as Record<string,unknown>;
async function login(username:string):Promise<Session>{
  const key=username==='operaciones'?'DEMO_OPERATIONS_PASSWORD':username==='comercial'?'DEMO_SALES_PASSWORD':'DEMO_ADMIN_PASSWORD';
  const response=await app.inject({method:'POST',url:'/api/login',headers:{origin},payload:{username,password:required(key)}});
  expect(response.statusCode).toBe(200);
  const cookie=String(response.headers['set-cookie']).split(';')[0]!;
  const session=await app.inject({method:'GET',url:'/api/session',headers:{cookie}});
  expect(session.statusCode).toBe(200);
  return {cookie,csrf:session.json<{csrfToken:string}>().csrfToken};
}
async function write(method:'POST'|'PATCH',url:string,payload:unknown,session=operations,key?:string):Promise<LightMyRequestResponse>{
  return app.inject({method,url,payload:JSON.stringify(payload),headers:{'content-type':'application/json',origin,cookie:session.cookie,'x-csrf-token':session.csrf,...(key?{'idempotency-key':key}:{})}});
}
async function product(){
  const response=await write('POST','/api/products',{sku:'T-'+randomUUID(),name:'Producto ficticio '+runId,reason:'Prueba aislada'});
  expect(response.statusCode).toBe(201);
  return response.json<{id:string;sku:string;name:string}>();
}
async function move(id:string,quantity:unknown,type='IN',key=randomUUID(),session=operations,reason='Prueba aislada'){
  return write('POST','/api/products/'+id+'/movements',{type,quantity,reason},session,key);
}
async function state(id:string){
  const balance=(await pool.query('SELECT physical::int,reserved::int FROM p12.stock WHERE product_id=$1',[id])).rows[0];
  const ledger=(await pool.query('SELECT count(*)::int AS count,COALESCE(sum(delta),0)::int AS total FROM p12.movements WHERE product_id=$1',[id])).rows[0];
  return {...balance,...ledger};
}
beforeAll(async()=>{
  await guardTestDatabase(pool,raw);
  await guardTestDatabase(owner,ownerRaw);
  observations.postgres=(await pool.query('SHOW server_version')).rows[0];
  app=await buildApp(config,pool);
  operations=await login('operaciones');sales=await login('comercial');admin=await login('administracion');
});
afterAll(async()=>{
  if(app)await app.close();
  await pool.end();await owner.end();
  await mkdir('.local/evidence/integration',{recursive:true});
  await writeFile('.local/evidence/integration/inventory-regression.json',JSON.stringify(observations,null,2));
});
describe('HTTP y PostgreSQL real',()=>{
  it('mantiene la sonda PostgreSQL con nombre público separado de la identidad persistida',async()=>{
    const response=await app.inject('/api/health');
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({status:'ok',project:'Inventario y reservas'});
    expect((await pool.query('SELECT project FROM p12.resource_identity')).rows).toEqual([{project:'P12'}]);
  });
  it('rechaza base de desarrollo antes de cualquier preparación',async()=>{
    await expect(guardTestDatabase(pool,required('DATABASE_URL'))).rejects.toThrow('Destino de inventario');
    scenarios.guard={expected:'rechazo de desarrollo',observed:'rechazo antes de escrituras'};
  });
  it('401 sin sesión y 403 Comercial sin efectos',async()=>{
    expect((await app.inject('/api/products')).statusCode).toBe(401);
    const p=await product(),before=await state(p.id);
    expect((await write('POST','/api/products',{sku:'FORBIDDEN',name:'No crear',reason:'Prueba'},sales)).statusCode).toBe(403);
    expect((await move(p.id,1,'IN',randomUUID(),sales)).statusCode).toBe(403);
    expect(await state(p.id)).toEqual(before);
    scenarios.permissions={expected:'401,403 y ningún efecto',observed:'401,403; saldo y libro conservados'};
  });
  it('valida cantidades estrictas, SKU único, estado, límite y disponibilidad',async()=>{
    const p=await product();
    const before=await state(p.id);
    for(const quantity of [0,-1,1.1,'3','abc',1000001,null])expect((await move(p.id,quantity)).statusCode).toBe(400);
    expect((await write('POST','/api/products/'+p.id+'/movements',{type:'IN',quantity:1,reason:'x',delta:100},operations,randomUUID())).statusCode).toBe(400);
    expect((await move(p.id,1,'OUT')).statusCode).toBe(409);
    expect(await state(p.id)).toEqual(before);
    expect((await write('POST','/api/products',{sku:' '+p.sku.toLowerCase()+' ',name:'Duplicado',reason:'Prueba'})).statusCode).toBe(409);
    expect((await write('PATCH','/api/products/'+p.id,{name:p.name,active:false,reason:'Desactivar fixture'})).statusCode).toBe(200);
    expect((await move(p.id,1)).statusCode).toBe(409);
    expect(await state(p.id)).toEqual(before);
    expect((await write('PATCH','/api/products/'+p.id,{name:p.name,active:true,reason:'Reactivar fixture'})).statusCode).toBe(200);
    expect((await move(p.id,1000000)).statusCode).toBe(201);
    expect((await write('PATCH','/api/products/'+p.id,{name:p.name,active:false,reason:'No permitido con saldo'})).statusCode).toBe(409);
    // Fixture privado del máximo: no modifica desarrollo ni el servicio operativo.
    const capped=await product();
    await owner.query('UPDATE p12.stock SET physical=1000000000 WHERE product_id=$1',[capped.id]);
    try {
      expect((await move(capped.id,1)).statusCode).toBe(409);
      expect((await state(capped.id)).count).toBe(0);
    } finally {await owner.query('UPDATE p12.stock SET physical=0 WHERE product_id=$1',[capped.id]);}
    scenarios.validations={expected:'400/409 sin efectos; frontera 1.000.000 válida',observed:'cumplido; fixture de saldo máximo restaurado'};
  });
  it('persiste 10 - 3 = 7, historia, catálogo auditado y conserva tras reiniciar API',async()=>{
    const p=await product();
    expect((await move(p.id,10)).statusCode).toBe(201);
    expect((await move(p.id,3,'OUT')).statusCode).toBe(201);
    expect(await state(p.id)).toEqual({physical:7,reserved:0,count:2,total:7});
    await app.close();app=await buildApp(config,pool);
    const read=await app.inject({url:'/api/products/'+p.id,headers:{cookie:operations.cookie}});
    expect(read.statusCode).toBe(200);expect(read.json().available).toBe(7);
    const history=await app.inject({url:'/api/products/'+p.id+'/history?page=1',headers:{cookie:sales.cookie}});
    expect(history.statusCode).toBe(200);expect(history.json().items).toHaveLength(2);
    expect(history.json().items.every((item:{actor:string;reason:string;createdAt:string})=>item.actor&&item.reason&&item.createdAt)).toBe(true);
    expect((await pool.query('SELECT count(*)::int AS n FROM p12.catalog_audit WHERE product_id=$1',[p.id])).rows[0].n).toBe(1);
    scenarios.persistence={expected:'7/0/7 y dos movimientos tras reinicio',observed:'7/0/7, dos movimientos, sesión persistida'};
  });
  it('idempotencia posterior y concurrente, conflicto de cuerpo y aislamiento de actor',async()=>{
    const p=await product(),key=randomUUID();
    const first=await move(p.id,10,'IN',key);
    expect(first.statusCode).toBe(201);
    const repeats=await Promise.all(Array.from({length:6},()=>move(p.id,10,'IN',key)));
    expect(repeats.every(reply=>reply.statusCode===201&&reply.headers['idempotency-replayed']==='true')).toBe(true);
    expect(repeats.every(reply=>reply.json().id===first.json().id)).toBe(true);
    expect((await move(p.id,11,'IN',key)).statusCode).toBe(409);
    expect((await move(p.id,10,'IN',key,operations,'Prueba aislada ')).statusCode).toBe(409);
    expect(await state(p.id)).toEqual({physical:10,reserved:0,count:1,total:10});
    await app.close();app=await buildApp(config,pool);
    expect((await move(p.id,10,'IN',key)).json().id).toBe(first.json().id);
    expect((await move(p.id,10,'IN',key,sales)).statusCode).toBe(403);
    expect((await move(p.id,10,'IN',key,admin)).statusCode).toBe(201);
    const freshKey=randomUUID(),fresh=await product();
    const simultaneous=await Promise.all(Array.from({length:8},()=>move(fresh.id,2,'IN',freshKey)));
    expect(simultaneous.every(reply=>reply.statusCode===201)).toBe(true);
    expect(new Set(simultaneous.map(reply=>reply.json().id)).size).toBe(1);
    expect(await state(fresh.id)).toEqual({physical:2,reserved:0,count:1,total:2});
    const rejected=randomUUID();
    expect((await move(fresh.id,3,'OUT',rejected)).statusCode).toBe(409);
    expect((await pool.query('SELECT 1 FROM p12.operations WHERE key=$1',[rejected])).rowCount).toBe(0);
    expect((await move(fresh.id,1)).statusCode).toBe(201);
    expect((await move(fresh.id,3,'OUT',rejected)).statusCode).toBe(201);
    scenarios.idempotency={expected:'un efecto por actor/clave; reinicio conserva; conflictos no consumen',observed:'cumplido; 8 solicitudes nuevas concurrentes, 1 movimiento'};
  });
  it('diez salidas solapadas de 3 sobre 10 producen 3 éxitos, 7 conflictos y 1 restante',async()=>{
    const p=await product();
    expect((await move(p.id,10)).statusCode).toBe(201);
    const gate=await owner.connect();
    let requests:Promise<LightMyRequestResponse>[]|undefined;
    let observed:unknown[];
    try {
      await gate.query('BEGIN');
      const gatePid=(await gate.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
      await gate.query('SELECT * FROM p12.stock WHERE product_id=$1 FOR UPDATE',[p.id]);
      requests=Array.from({length:10},()=>move(p.id,3,'OUT'));
      const deadline=Date.now()+1800;
      do {
        observed=(await pool.query("SELECT pid,wait_event_type,wait_event,pg_blocking_pids(pid) AS blockers FROM pg_stat_activity WHERE datname=current_database() AND application_name='p12-api-test' AND wait_event_type='Lock'")).rows;
        if(observed.length>=2)break;
        await delay(15);
      }while(Date.now()<deadline);
      expect(observed.length).toBeGreaterThanOrEqual(2);
      scenarios.overlap={method:'SELECT FOR UPDATE en conexión de control; pg_stat_activity observa varias sesiones bloqueadas antes de COMMIT',gatePid,waiting:observed};
    }finally{
      await gate.query('ROLLBACK');gate.release();
      if(requests)await Promise.allSettled(requests);
    }
    const replies=await Promise.all(requests!);
    const statuses=replies.map(reply=>reply.statusCode);
    expect(statuses.filter(status=>status===201)).toHaveLength(3);
    expect(statuses.filter(status=>status===409)).toHaveLength(7);
    expect(replies.filter(reply=>reply.statusCode===409).every(reply=>reply.json().error.code==='INSUFFICIENT_STOCK')).toBe(true);
    expect(await state(p.id)).toEqual({physical:1,reserved:0,count:4,total:1});
    scenarios.concurrency={expected:'3 éxitos,7 conflictos; F=1; entrada+3 salidas',observed:{statuses,state:await state(p.id)}};
  });
  it('espera de bloqueo agotada devuelve 503 y rollback sin clave huérfana',async()=>{
    const p=await product(),gate=await owner.connect(),key=randomUUID();
    try{
      await gate.query('BEGIN');await gate.query('SELECT * FROM p12.stock WHERE product_id=$1 FOR UPDATE',[p.id]);
      const blocked=await move(p.id,1,'IN',key);
      expect(blocked.statusCode).toBe(503);
      expect(blocked.json().error.code).toBe('RETRYABLE');
    }finally {await gate.query('ROLLBACK');gate.release();}
    expect(await state(p.id)).toEqual({physical:0,reserved:0,count:0,total:0});
    expect((await pool.query('SELECT 1 FROM p12.operations WHERE key=$1',[key])).rowCount).toBe(0);
    expect((await move(p.id,1,'IN',key)).statusCode).toBe(201);
    scenarios.lockTimeout={expected:'503 transitorio y reintento único',observed:'cumplido; lock_timeout=3s'};
  });
  it('fallo SQL tras actualizar saldo revierte saldo, movimiento y clave',async()=>{
    const p=await product(),key=randomUUID();
    await owner.query("CREATE OR REPLACE FUNCTION p12.test_fail_movement() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.reason='INVENTORY_FAULT_ATOMICITY' THEN RAISE EXCEPTION 'controlled test failure'; END IF; RETURN NEW; END $$");
    await owner.query('CREATE TRIGGER test_fail_movement BEFORE INSERT ON p12.movements FOR EACH ROW EXECUTE FUNCTION p12.test_fail_movement()');
    try {
      const failed=await move(p.id,4,'IN',key,operations,'INVENTORY_FAULT_ATOMICITY');
      expect(failed.statusCode).toBe(500);
      expect(failed.body).not.toContain('controlled test failure');
      expect(await state(p.id)).toEqual({physical:0,reserved:0,count:0,total:0});
      expect((await pool.query('SELECT 1 FROM p12.operations WHERE key=$1',[key])).rowCount).toBe(0);
    }finally{
      await owner.query('DROP TRIGGER test_fail_movement ON p12.movements');
      await owner.query('DROP FUNCTION p12.test_fail_movement()');
    }
    expect((await move(p.id,4,'IN',key,operations,'INVENTORY_FAULT_ATOMICITY')).statusCode).toBe(201);
    expect(await state(p.id)).toEqual({physical:4,reserved:0,count:1,total:4});
    scenarios.atomicity={expected:'rollback total entre UPDATE saldo e INSERT movimiento; retry único',observed:'cumplido con trigger de prueba exclusivo p12_test y retirado en finally'};
  });
  it('rol de ejecución sin propiedad, superusuario, UPDATE/DELETE del libro ni auditoría; CHECK reales',async()=>{
    expect((await verifyRuntimeIdentity(pool)).actor).toBe('p12_runtime');
    await expect(verifyRuntimeIdentity(owner)).rejects.toThrow('Identidad');
    const role=(await pool.query('SELECT current_user,rolsuper,rolcreatedb,rolcreaterole FROM pg_roles WHERE rolname=current_user')).rows[0];
    expect(role).toEqual({current_user:'p12_runtime',rolsuper:false,rolcreatedb:false,rolcreaterole:false});
    expect((await pool.query("SELECT pg_get_userbyid(nspowner) AS owner FROM pg_namespace WHERE nspname='p12'")).rows[0].owner).toBe('p12_migrator');
    for(const table of ['movements','catalog_audit']) for(const verb of ['UPDATE','DELETE']){
      const before=(await pool.query('SELECT count(*)::int AS n FROM p12.'+table)).rows[0].n;
      await expect(pool.query(verb==='UPDATE'?'UPDATE p12.'+table+' SET id=id WHERE false':'DELETE FROM p12.'+table+' WHERE false')).rejects.toMatchObject({code:'42501'});
      expect((await pool.query('SELECT count(*)::int AS n FROM p12.'+table)).rows[0].n).toBe(before);
    }
    const p=await product();
    for(const [physical,reserved] of [[-1,0],[1000000001,0],[0,1],[0,-1]])
      await expect(pool.query('UPDATE p12.stock SET physical=$2,reserved=$3 WHERE product_id=$1',[p.id,physical,reserved])).rejects.toMatchObject({code:'23514'});
    expect(await state(p.id)).toEqual({physical:0,reserved:0,count:0,total:0});
    scenarios.databasePermissions={expected:'rol no propietario/no superusuario; 42501 en libro/auditoría; 23514 en saldos',observed:'cumplido'};
  });
  it('sesiones: cookie, CSRF, origen, rol vigente, inactivo, expiración y logout',async()=>{
    const loginReply=await app.inject({method:'POST',url:'/api/login',headers:{origin},payload:{username:'administracion',password:required('DEMO_ADMIN_PASSWORD')}});
    expect(String(loginReply.headers['set-cookie'])).toContain('HttpOnly');
    expect(String(loginReply.headers['set-cookie'])).toContain('SameSite=Strict');
    expect(String(loginReply.headers['set-cookie'])).not.toContain('Secure');
    const session=await login('administracion');
    const missingCsrf=await app.inject({method:'POST',url:'/api/logout',headers:{origin,cookie:session.cookie}});
    expect(missingCsrf.statusCode).toBe(403);
    expect((await app.inject({method:'POST',url:'/api/logout',headers:{origin:'https://invalid.example',cookie:session.cookie,'x-csrf-token':session.csrf}})).statusCode).toBe(403);
    expect((await app.inject({method:'POST',url:'/api/login',headers:{origin:'https://invalid.example'},payload:{username:'operaciones',password:'incorrecta'}})).statusCode).toBe(403);
    const id=(await owner.query("SELECT id FROM p12.users WHERE username='administracion'")).rows[0].id;
    try {
      await owner.query("UPDATE p12.users SET role='SALES' WHERE id=$1",[id]);
      expect((await write('POST','/api/products',{sku:'NO',name:'No crear',reason:'Prueba rol vigente'},session)).statusCode).toBe(403);
      await owner.query("UPDATE p12.users SET role='ADMIN',active=false WHERE id=$1",[id]);
      expect((await app.inject({url:'/api/session',headers:{cookie:session.cookie}})).statusCode).toBe(401);
    }finally {await owner.query("UPDATE p12.users SET role='ADMIN',active=true WHERE id=$1",[id]);}
    await owner.query("UPDATE p12.sessions SET expires_at=clock_timestamp()-interval '1 second' WHERE user_id=$1",[id]);
    expect((await app.inject({url:'/api/session',headers:{cookie:session.cookie}})).statusCode).toBe(401);
    const fresh=await login('administracion');
    expect((await write('POST','/api/logout',{},fresh)).statusCode).toBe(200);
    expect((await app.inject({url:'/api/session',headers:{cookie:fresh.cookie}})).statusCode).toBe(401);
    admin=await login('administracion');
    scenarios.sessions={expected:'cookie HttpOnly/SameSite; CSRF/origen 403; revocación, expiración y logout 401',observed:'cumplido; Secure HTTPS cubierto además por configuración unitaria'};
  });

  it('la segunda clave idéntica espera el UNIQUE mientras la primera espera existencias',async()=>{
    const p=await product(),key=randomUUID(),gate=await owner.connect();
    let requests:Promise<LightMyRequestResponse>[]|undefined;
    let observed:Record<string,unknown>[];
    try{
      await gate.query('BEGIN');
      await gate.query('SELECT * FROM p12.stock WHERE product_id=$1 FOR UPDATE',[p.id]);
      requests=Array.from({length:2},()=>move(p.id,5,'IN',key));
      const deadline=Date.now()+1800;
      do{
        observed=(await pool.query("SELECT pid,wait_event_type,wait_event,query LIKE 'INSERT INTO p12.operations%' AS key_claim FROM pg_stat_activity WHERE datname=current_database() AND application_name='p12-api-test' AND wait_event_type='Lock'")).rows;
        if(observed.length>=2&&observed.some(row=>row.key_claim))break;
        await delay(15);
      }while(Date.now()<deadline);
    }finally{
      await gate.query('ROLLBACK');gate.release();
      if(requests)await Promise.allSettled(requests);
    }
    const replies=await Promise.all(requests!);
    expect(observed.length).toBeGreaterThanOrEqual(2);
    expect(observed.some(row=>row.key_claim)).toBe(true);
    expect(replies.map(reply=>reply.statusCode)).toEqual([201,201]);
    expect(new Set(replies.map(reply=>reply.json().id)).size).toBe(1);
    expect(await state(p.id)).toEqual({physical:5,reserved:0,count:1,total:5});
    scenarios.sameKeyOverlap={expected:'un bloqueo en clave UNIQUE y otro en existencias; un único efecto',observed,state:await state(p.id)};
  });
  it('historia paginada y cambios de catálogo auditados sin modificar saldos',async()=>{
    const p=await product();
    for(let i=0;i<21;i++)expect((await move(p.id,1)).statusCode).toBe(201);
    const before=await state(p.id);
    expect((await write('PATCH','/api/products/'+p.id,{name:'Nombre ficticio revisado',active:true,reason:'Corrección de nombre'})).statusCode).toBe(200);
    expect(await state(p.id)).toEqual(before);
    const first=await app.inject({url:'/api/products/'+p.id+'/history?page=1',headers:{cookie:operations.cookie}});
    const second=await app.inject({url:'/api/products/'+p.id+'/history?page=2',headers:{cookie:operations.cookie}});
    expect(first.json().items).toHaveLength(20);expect(first.json().hasNext).toBe(true);
    expect(second.json().items).toHaveLength(1);expect(second.json().hasNext).toBe(false);
    expect(new Set([...first.json().items,...second.json().items].map((row:{id:string})=>row.id)).size).toBe(21);
    expect((await pool.query('SELECT count(*)::int AS n FROM p12.catalog_audit WHERE product_id=$1',[p.id])).rows[0].n).toBe(2);
    scenarios.pagination={expected:'20+1 movimientos distintos; auditoría de alta y edición; saldo conservado',observed:'cumplido'};
  });
  it('limita login y emite Secure en configuración HTTPS',async()=>{
    const isolated=await buildApp({...config,origins:['https://inventory.example.invalid'],secureCookie:true},pool);
    try{
      const response=await isolated.inject({method:'POST',url:'/api/login',headers:{origin:'https://inventory.example.invalid'},
        payload:{username:'administracion',password:required('DEMO_ADMIN_PASSWORD')}});
      expect(response.statusCode).toBe(200);expect(String(response.headers['set-cookie'])).toContain('Secure');
      for(let i=0;i<9;i++){
        const rejected=await isolated.inject({method:'POST',url:'/api/login',headers:{origin:'https://inventory.example.invalid'},payload:{username:'inexistente',password:'Credencial ficticia inválida'}});
        expect(rejected.statusCode).toBe(401);
      }
      const limited=await isolated.inject({method:'POST',url:'/api/login',headers:{origin:'https://inventory.example.invalid'},payload:{username:'inexistente',password:'Credencial ficticia inválida'}});
      expect(limited.statusCode).toBe(429);expect(limited.json().error.code).toBe('LOGIN_RATE_LIMIT');
    }finally{await isolated.close();}
    scenarios.loginProtection={expected:'máximo 10 accesos/IP/15 minutos, 11→429; Secure bajo HTTPS',observed:'cumplido en integración HTTP inyectada, sin despliegue TLS'};
  });

  it('conciliación SQL independiente en una instantánea consistente',async()=>{
    const client=await pool.connect();
    try {
      const result=await client.query(await readFile('sql/reconcile.sql','utf8'));
      const entries=result as unknown as {rows:Record<string,unknown>[]}[];
      const balances=entries.flatMap(entry=>entry.rows).filter(row=>'reconciled' in row);
      expect(balances.length).toBeGreaterThan(0);
      expect(balances.every(row=>row.reconciled===true)).toBe(true);
      scenarios.reconciliation={expected:'F=SUM(delta),R=reservas ACTIVAS,D=F-R en la base',observed:'cumplido',products:balances.length};
    }finally{client.release();}
  });
});
