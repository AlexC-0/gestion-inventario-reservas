import { beforeAll,afterAll,describe,it,expect } from 'vitest';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { readFile,mkdir,writeFile } from 'node:fs/promises';
import type { FastifyInstance,LightMyRequestResponse } from 'fastify';
import { createPool } from '../../apps/api/src/db.js';
import { buildApp } from '../../apps/api/src/app.js';
import { required } from '../../apps/api/src/config.js';
import { hashPassword } from '../../apps/api/src/auth/password.js';
import { guardTestDatabase } from '../../scripts/test-database.js';
import { reconcile,assertReconciled } from '../../apps/api/src/reconciliation.js';
import type { ReservationInput } from '../../apps/api/src/reservations/rules.js';
const raw=required('TEST_DATABASE_URL'),ownerRaw=required('TEST_MIGRATION_DATABASE_URL');
const pool=createPool(raw,'p12-reservation-test'),owner=createPool(ownerRaw,'p12-reservation-owner'),observer=createPool(raw,'p12-reservation-observer');
const origin='http://localhost:3000',config={databaseUrl:raw,origins:[origin],secureCookie:false,sessionTtlSeconds:3600};
type Session={cookie:string;csrf:string;id:string};
let app:FastifyInstance,sales:Session,otherSales:Session,admin:Session,operations:Session;
const runId=randomUUID();
const evidence:Record<string,unknown>={command:'npm run test:integration',database:'p12_test',node:process.version,runId,scenarios:{}};
const scenarios=evidence.scenarios as Record<string,unknown>;
async function login(username:string,password:string):Promise<Session>{
  const response=await app.inject({method:'POST',url:'/api/login',headers:{origin},payload:{username,password}});
  expect(response.statusCode).toBe(200);
  const cookie=String(response.headers['set-cookie']).split(';')[0]!;
  const session=await app.inject({url:'/api/session',headers:{cookie}});
  expect(session.statusCode).toBe(200);
  const data=session.json<{csrfToken:string;user:{id:string}}>();
  return {cookie,csrf:data.csrfToken,id:data.user.id};
}
async function request(method:'POST'|'PATCH',url:string,payload:unknown,session=sales,key=randomUUID()):Promise<LightMyRequestResponse>{
  return app.inject({method,url,payload:JSON.stringify(payload),headers:{'content-type':'application/json',origin,cookie:session.cookie,'x-csrf-token':session.csrf,'idempotency-key':key}});
}
async function product(stock=10){
  const created=await request('POST','/api/products',{sku:'RES-'+randomUUID(),name:'Producto ficticio de reservas',reason:'Producto de prueba de reservas'},operations);
  expect(created.statusCode).toBe(201);
  const data=created.json<{id:string;name:string}>();
  if(stock)expect((await movement(data.id,stock)).statusCode).toBe(201);
  return data;
}
async function movement(id:string,quantity:number,type='IN',key=randomUUID(),actor=operations){
  return request('POST','/api/products/'+id+'/movements',{type,quantity,reason:'Movimiento ficticio de reservas'},actor,key);
}
const body=(lines:{productId:string;quantity:number}[],reason='Reserva ficticia '+randomUUID()):ReservationInput=>({reason,lines});
const create=(input:ReservationInput,key=randomUUID(),actor=sales)=>request('POST','/api/reservations',input,actor,key);
const cancel=(id:string,key=randomUUID(),actor=sales,reason='Cancelación ficticia')=>request('POST','/api/reservations/'+id+'/cancel',{reason},actor,key);
async function balance(id:string){
  const row=(await pool.query('SELECT physical::int,reserved::int,(physical-reserved)::int AS available FROM p12.stock WHERE product_id=$1',[id])).rows[0];
  const ledger=(await pool.query('SELECT count(*)::int AS movements,COALESCE(sum(delta),0)::int AS ledger FROM p12.movements WHERE product_id=$1',[id])).rows[0];
  return {...row,...ledger};
}
async function counts(){
  return (await pool.query('SELECT (SELECT count(*)::int FROM p12.reservations) AS reservations,(SELECT count(*)::int FROM p12.reservation_lines) AS lines,(SELECT count(*)::int FROM p12.reservation_events) AS events')).rows[0];
}
async function noKey(key:string){expect((await pool.query('SELECT 1 FROM p12.operations WHERE actor_id=$1 AND key=$2',[sales.id,key])).rowCount).toBe(0);}
async function gated(ids:string[],run:()=>Promise<LightMyRequestResponse>[]){
  const gate=await owner.connect();
  let requests:Promise<LightMyRequestResponse>[]|undefined;
  let observed:Record<string,unknown>[];
  try{
    await gate.query('BEGIN');
    await gate.query('SELECT * FROM p12.stock WHERE product_id=ANY($1::uuid[]) ORDER BY product_id FOR UPDATE',[ids]);
    requests=run();
    const deadline=Date.now()+1800;
    do{
      observed=(await observer.query("SELECT pid,wait_event_type,wait_event,pg_blocking_pids(pid) AS blockers,query LIKE 'INSERT INTO p12.operations%' AS key_claim,query LIKE '%ORDER BY product_id FOR UPDATE%' AS ordered_stock FROM pg_stat_activity WHERE datname=current_database() AND application_name='p12-reservation-test' AND wait_event_type='Lock'")).rows;
      if(observed.length>=2)break;
      await delay(15);
    }while(Date.now()<deadline);
  }finally{
    await gate.query('ROLLBACK');gate.release();
    if(requests)await Promise.allSettled(requests);
  }
  expect(observed.length).toBeGreaterThanOrEqual(2);
  return {responses:await Promise.all(requests!),observed};
}
beforeAll(async()=>{
  await guardTestDatabase(pool,raw);await guardTestDatabase(owner,ownerRaw);
  app=await buildApp(config,pool);
  const username='comercial-'+randomUUID(),id=randomUUID(),password=required('DEMO_SALES_PASSWORD');
  await owner.query("INSERT INTO p12.users(id,username,display_name,role,password_hash) VALUES($1,$2,'Comercial adicional ficticio','SALES',$3)",[id,username,await hashPassword(password)]);
  sales=await login('comercial',password);otherSales=await login(username,password);
  admin=await login('administracion',required('DEMO_ADMIN_PASSWORD'));
  operations=await login('operaciones',required('DEMO_OPERATIONS_PASSWORD'));
  evidence.postgres=(await pool.query('SHOW server_version')).rows[0];
});
afterAll(async()=>{
  if(app)await app.close();await pool.end();await owner.end();await observer.end();
  await mkdir('.local/evidence/integration',{recursive:true});
  await writeFile('.local/evidence/integration/reservations-regression.json',JSON.stringify(evidence,null,2));
});
describe('reservas en PostgreSQL real',()=>{
  it('reserva 3 sobre 10, cancela dos veces y conserva libro y eventos únicos',async()=>{
    const p=await product(),input=body([{productId:p.id,quantity:3}]);
    const created=await create(input);expect(created.statusCode).toBe(201);
    const id=created.json().id;
    expect(created.json().status).toBe('ACTIVE');
    expect(await balance(p.id)).toEqual({physical:10,reserved:3,available:7,movements:1,ledger:10});
    expect((await cancel(id)).statusCode).toBe(200);
    expect((await cancel(id)).statusCode).toBe(200);
    expect(await balance(p.id)).toEqual({physical:10,reserved:0,available:10,movements:1,ledger:10});
    const detail=(await app.inject({url:'/api/reservations/'+id,headers:{cookie:operations.cookie}})).json();
    expect(detail.lines).toHaveLength(1);expect(detail.lines[0].quantity).toBe(3);
    expect(detail.events.map((event:{type:string})=>event.type)).toEqual(['CREATED','CANCELLED']);
    scenarios.functional={expected:'10/3/7 → 10/0/10; segunda cancelación sin efecto',observed:{state:await balance(p.id),events:detail.events.map((event:{type:string})=>event.type)}};
  });
  it('retiene y libera exactamente todas las líneas sin movimientos físicos',async()=>{
    const a=await product(),b=await product(8),input=body([{productId:a.id,quantity:4},{productId:b.id,quantity:5}]);
    const created=await create(input);expect(created.statusCode).toBe(201);
    expect((await balance(a.id)).reserved).toBe(4);expect((await balance(b.id)).reserved).toBe(5);
    expect(created.json().lines).toHaveLength(2);
    expect((await cancel(created.json().id)).statusCode).toBe(200);
    expect(await balance(a.id)).toEqual({physical:10,reserved:0,available:10,movements:1,ledger:10});
    expect(await balance(b.id)).toEqual({physical:8,reserved:0,available:8,movements:1,ledger:8});
    scenarios.multiline={expected:'retención y liberación 4/5; físico y libro intactos',observed:'comprobado'};
  });
  it('rechaza insuficiencia multilínea, inactivos y duplicados sin efectos ni claves',async()=>{
    const a=await product(),b=await product(1),key=randomUUID(),before=await counts();
    const input=body([{productId:a.id,quantity:2},{productId:b.id,quantity:2}]);
    const result=await create(input,key);expect(result.statusCode).toBe(409);expect(result.json().error.code).toBe('INSUFFICIENT_STOCK');
    expect((await balance(a.id)).reserved).toBe(0);expect((await balance(b.id)).reserved).toBe(0);
    expect(await counts()).toEqual(before);await noKey(key);
    const inactive=await product(0);
    expect((await request('PATCH','/api/products/'+inactive.id,{name:inactive.name,active:false,reason:'Fixture inactivo'},operations)).statusCode).toBe(200);
    const inactiveKey=randomUUID();
    expect((await create(body([{productId:a.id,quantity:1},{productId:inactive.id,quantity:1}]),inactiveKey)).statusCode).toBe(409);
    await noKey(inactiveKey);
    expect((await create(body([{productId:a.id,quantity:1},{productId:a.id.toUpperCase(),quantity:2}]))).statusCode).toBe(400);
    expect(await counts()).toEqual(before);
    expect((await movement(b.id,1)).statusCode).toBe(201);
    expect((await create(input,key)).statusCode).toBe(201);
    scenarios.atomicRejection={expected:'409/400; ninguna retención parcial ni clave huérfana; posterior retry válido',observed:'comprobado'};
  });
  it('valida cantidades, cardinalidad, UUID y campos controlados por servidor',async()=>{
    const p=await product(),before=await counts();
    for(const quantity of [0,-1,1.5,'2',1000001,null]){
      expect((await request('POST','/api/reservations',{reason:'Inválida',lines:[{productId:p.id,quantity}]})).statusCode).toBe(400);
    }
    expect((await create(body([]))).statusCode).toBe(400);
    expect((await create(body(Array.from({length:51},()=>({productId:p.id,quantity:1}))))).statusCode).toBe(400);
    expect((await request('POST','/api/reservations',{reason:'Inválida',lines:[{productId:'sin-uuid',quantity:1}]})).statusCode).toBe(400);
    for(const extra of [{createdBy:otherSales.id},{status:'CANCELLED'},{reserved:0}]){
      expect((await request('POST','/api/reservations',{...body([{productId:p.id,quantity:1}]),...extra})).statusCode).toBe(400);
    }
    const noKeyResponse=await app.inject({method:'POST',url:'/api/reservations',headers:{origin,cookie:sales.cookie,'x-csrf-token':sales.csrf},payload:body([{productId:p.id,quantity:1}])});
    expect(noKeyResponse.statusCode).toBe(400);
    expect((await create(body([{productId:randomUUID(),quantity:1}]))).statusCode).toBe(404);
    expect(await counts()).toEqual(before);expect((await balance(p.id)).reserved).toBe(0);
    scenarios.validation={expected:'400 en entradas inválidas y clave ausente; 404 producto inexistente; sin efectos',observed:'comprobado'};
  });
  it('20 reservas concurrentes de 2 sobre 10 dan 5 éxitos y 15 conflictos reales',async()=>{
    const p=await product(),input=body([{productId:p.id,quantity:2}]);
    const {responses,observed}=await gated([p.id],()=>Array.from({length:20},()=>create(input)));
    expect(responses.filter(reply=>reply.statusCode===201)).toHaveLength(5);
    expect(responses.filter(reply=>reply.statusCode===409)).toHaveLength(15);
    expect(responses.filter(reply=>reply.statusCode===409).every(reply=>reply.json().error.code==='INSUFFICIENT_STOCK')).toBe(true);
    expect(await balance(p.id)).toEqual({physical:10,reserved:10,available:0,movements:1,ledger:10});
    expect((await pool.query("SELECT count(*)::int AS n FROM p12.reservations r JOIN p12.reservation_lines l ON l.reservation_id=r.id WHERE l.product_id=$1 AND r.status='ACTIVE'",[p.id])).rows[0].n).toBe(5);
    scenarios.concurrency={expected:'5 éxitos,15 conflictos;10/10/0;5 activas;solo entrada',observed:{statuses:responses.map(reply=>reply.statusCode),balance:await balance(p.id),waits:observed}};
  });
  it('reserva y salida de 7 sobre 10 no pueden ganar simultáneamente',async()=>{
    const p=await product();
    const {responses,observed}=await gated([p.id],()=>[create(body([{productId:p.id,quantity:7}])),movement(p.id,7,'OUT')]);
    expect(responses.filter(reply=>reply.statusCode===201)).toHaveLength(1);
    expect(responses.filter(reply=>reply.statusCode===409)).toHaveLength(1);
    expect(responses.find(reply=>reply.statusCode===409)!.json().error.code).toBe('INSUFFICIENT_STOCK');
    const actual=await balance(p.id);expect(actual.available).toBe(3);
    if(responses[0]!.statusCode===201)expect(actual).toEqual({physical:10,reserved:7,available:3,movements:1,ledger:10});
    else expect(actual).toEqual({physical:3,reserved:0,available:3,movements:2,ledger:3});
    scenarios.movementRace={expected:'solo una operación gana, D=3',observed:{statuses:responses.map(reply=>reply.statusCode),balance:actual,waits:observed}};
  });
  it('idempotencia canónica, aislamiento por actor y espacio compartido con movimientos',async()=>{
    const a=await product(),b=await product(),input=body([{productId:a.id,quantity:2},{productId:b.id,quantity:3}]),key=randomUUID();
    const first=await create(input,key);expect(first.statusCode).toBe(201);
    const reordered=await create({...input,lines:[...input.lines].reverse().map(line=>({...line,productId:line.productId.toUpperCase()}))},key);
    expect(reordered.statusCode).toBe(201);expect(reordered.headers['idempotency-replayed']).toBe('true');expect(reordered.json().id).toBe(first.json().id);
    expect((await create({...input,reason:input.reason+' '},key)).statusCode).toBe(409);
    expect((await create({...input,lines:[{productId:a.id,quantity:3}]},key)).statusCode).toBe(409);
    expect((await cancel(first.json().id,key)).statusCode).toBe(409);
    expect((await create(input,key,otherSales)).statusCode).toBe(201);
    const adminKey=randomUUID(),adminReservation=await create(body([{productId:a.id,quantity:1}]),adminKey,admin);
    expect(adminReservation.statusCode).toBe(201);
    const before=await balance(a.id);
    expect((await movement(a.id,1,'IN',adminKey,admin)).statusCode).toBe(409);
    expect(await balance(a.id)).toEqual(before);
    const movementKey=randomUUID();expect((await movement(a.id,1,'IN',movementKey,admin)).statusCode).toBe(201);
    expect((await create(body([{productId:a.id,quantity:1}]),movementKey,admin)).statusCode).toBe(409);
    await app.close();app=await buildApp(config,pool);
    const afterRestart=await create(input,key);expect(afterRestart.statusCode).toBe(201);expect(afterRestart.json().id).toBe(first.json().id);
    expect((await cancel(first.json().id)).statusCode).toBe(200);
    expect((await create(input,key)).json().status).toBe('ACTIVE');
    const current=(await app.inject({url:'/api/reservations/'+first.json().id,headers:{cookie:sales.cookie}})).json();
    expect(current.status).toBe('CANCELLED');
    scenarios.idempotency={expected:'reordenación/caso UUID reproduce; cambios409; aislamiento actor; clave compartida; persistencia reinicio; GET actual tras replay histórico',observed:'comprobado'};
  });
  it('creación simultánea con misma clave produce una reserva y una retención',async()=>{
    const p=await product(),input=body([{productId:p.id,quantity:4}]),key=randomUUID(),before=await counts();
    const {responses,observed}=await gated([p.id],()=>[create(input,key),create(input,key)]);
    expect(responses.every(reply=>reply.statusCode===201)).toBe(true);
    expect(new Set(responses.map(reply=>reply.json().id)).size).toBe(1);
    expect(observed.some(row=>row.key_claim)).toBe(true);
    expect((await counts()).reservations-before.reservations).toBe(1);
    expect((await balance(p.id)).reserved).toBe(4);
    scenarios.sameKeyCreation={expected:'un INSERT espera UNIQUE; una cabecera y una retención',observed:{waits:observed,balance:await balance(p.id)}};
  });
  it('cancelaciones solapadas con igual y distinta clave liberan una vez',async()=>{
    const p=await product(),created=await create(body([{productId:p.id,quantity:6}])),id=created.json().id,key=randomUUID();
    const {responses,observed}=await gated([p.id],()=>[cancel(id,key),cancel(id,key),...Array.from({length:4},()=>cancel(id))]);
    expect(responses.every(reply=>reply.statusCode===200)).toBe(true);
    expect(await balance(p.id)).toEqual({physical:10,reserved:0,available:10,movements:1,ledger:10});
    expect((await pool.query("SELECT count(*)::int AS n FROM p12.reservation_events WHERE reservation_id=$1 AND type='CANCELLED'",[id])).rows[0].n).toBe(1);
    expect((await cancel(id,key,sales,'Otro motivo')).statusCode).toBe(409);
    expect((await cancel(id,randomUUID(),sales,'Nuevo intento sin segunda liberación')).statusCode).toBe(200);
    await app.close();app=await buildApp(config,pool);
    expect((await cancel(id,key)).statusCode).toBe(200);
    scenarios.cancellationRace={expected:'todas200;una liberación/un evento; cambio de cuerpo409; replay tras reinicio',observed:{waits:observed,balance:await balance(p.id)}};
  });
  it('cuerpos con orden inverso bloquean productos en el mismo orden',async()=>{
    const a=await product(),b=await product(),input=body([{productId:a.id,quantity:2},{productId:b.id,quantity:3}]);
    const {responses,observed}=await gated([a.id,b.id],()=>[create(input),create({...input,lines:[...input.lines].reverse()})]);
    expect(responses.every(reply=>reply.statusCode===201)).toBe(true);
    expect(observed.every(row=>row.ordered_stock===true)).toBe(true);
    expect((await balance(a.id)).reserved).toBe(4);expect((await balance(b.id)).reserved).toBe(6);
    scenarios.lockOrder={expected:'dos201, mismo ORDER BY UUID antes de FOR UPDATE; sin interbloqueo',observed};
  });
  it('rollback tras retener y antes del evento revierte cabecera, líneas, saldos y clave',async()=>{
    const a=await product(),b=await product(),reason='FAULT_CREATE_'+runId,input=body([{productId:a.id,quantity:3},{productId:b.id,quantity:4}],reason),key=randomUUID(),before=await counts();
    await owner.query("CREATE FUNCTION p12.test_reservation_create_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.reason LIKE 'FAULT_CREATE_%' THEN RAISE EXCEPTION 'controlled creation failure'; END IF; RETURN NEW; END $$");
    await owner.query('CREATE TRIGGER test_reservation_create_failure BEFORE INSERT ON p12.reservation_events FOR EACH ROW EXECUTE FUNCTION p12.test_reservation_create_failure()');
    try{
      const response=await create(input,key);expect(response.statusCode).toBe(500);expect(response.body).not.toContain('controlled creation failure');
      expect(await counts()).toEqual(before);await noKey(key);
      expect((await balance(a.id)).reserved).toBe(0);expect((await balance(b.id)).reserved).toBe(0);
    }finally{
      await owner.query('DROP TRIGGER test_reservation_create_failure ON p12.reservation_events');await owner.query('DROP FUNCTION p12.test_reservation_create_failure()');
    }
    expect((await create(input,key)).statusCode).toBe(201);
    expect((await balance(a.id)).reserved).toBe(3);expect((await balance(b.id)).reserved).toBe(4);
    scenarios.createRollback={expected:'500 controlado después de UPDATE; rollback total y reintento único',observed:'comprobado; trigger retirado en finally'};
  });
  it('rollback de cancelación conserva ACTIVA, líneas, reservas y evento original',async()=>{
    const p=await product(),created=await create(body([{productId:p.id,quantity:5}])),id=created.json().id,key=randomUUID(),before=await counts();
    await owner.query("CREATE FUNCTION p12.test_reservation_cancel_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.type='CANCELLED' AND NEW.reason='FAULT_CANCEL' THEN RAISE EXCEPTION 'controlled cancellation failure'; END IF; RETURN NEW; END $$");
    await owner.query('CREATE TRIGGER test_reservation_cancel_failure BEFORE INSERT ON p12.reservation_events FOR EACH ROW EXECUTE FUNCTION p12.test_reservation_cancel_failure()');
    try{
      const response=await cancel(id,key,sales,'FAULT_CANCEL');expect(response.statusCode).toBe(500);
      expect(await counts()).toEqual(before);await noKey(key);expect((await balance(p.id)).reserved).toBe(5);
      expect((await pool.query('SELECT status FROM p12.reservations WHERE id=$1',[id])).rows[0].status).toBe('ACTIVE');
    }finally{
      await owner.query('DROP TRIGGER test_reservation_cancel_failure ON p12.reservation_events');await owner.query('DROP FUNCTION p12.test_reservation_cancel_failure()');
    }
    expect((await cancel(id,key,sales,'FAULT_CANCEL')).statusCode).toBe(200);expect((await balance(p.id)).reserved).toBe(0);
    scenarios.cancelRollback={expected:'rollback de estado, retenciones, evento nuevo y clave; reintento libera una vez',observed:'comprobado; trigger retirado en finally'};
  });
  it('permisos reales, propiedad, rol vigente, usuario activo, CSRF y origen antes de replay',async()=>{
    const p=await product(),input=body([{productId:p.id,quantity:2}]),key=randomUUID(),created=await create(input,key),id=created.json().id;
    expect((await app.inject({method:'POST',url:'/api/reservations',headers:{origin},payload:input})).statusCode).toBe(401);
    expect((await create(input,randomUUID(),operations)).statusCode).toBe(403);
    expect((await cancel(id,randomUUID(),operations)).statusCode).toBe(403);
    expect((await cancel(id,randomUUID(),otherSales)).statusCode).toBe(403);
    expect((await app.inject({method:'POST',url:'/api/reservations',headers:{origin,cookie:sales.cookie},payload:input})).statusCode).toBe(403);
    expect((await app.inject({method:'POST',url:'/api/reservations',headers:{origin:'https://invalid.example',cookie:sales.cookie,'x-csrf-token':sales.csrf},payload:input})).statusCode).toBe(403);
    try{
      await owner.query("UPDATE p12.users SET role='OPERATIONS' WHERE id=$1",[sales.id]);
      expect((await create(input,key)).statusCode).toBe(403);
      await owner.query("UPDATE p12.users SET role='SALES',active=false WHERE id=$1",[sales.id]);
      expect((await create(input,key)).statusCode).toBe(401);
    }finally{await owner.query("UPDATE p12.users SET role='SALES',active=true WHERE id=$1",[sales.id]);}
    const adminKey=randomUUID();expect((await cancel(id,adminKey,admin)).statusCode).toBe(200);
    try{
      await owner.query("UPDATE p12.users SET role='SALES' WHERE id=$1",[admin.id]);
      expect((await cancel(id,adminKey,admin)).statusCode).toBe(403);
    }finally{await owner.query("UPDATE p12.users SET role='ADMIN' WHERE id=$1",[admin.id]);}
    expect((await request('PATCH','/api/reservations/'+id,{status:'ACTIVE'})).statusCode).toBe(404);
    expect((await request('POST','/api/reservations/'+id+'/confirm',{reason:'Terminal incompatible'})).statusCode).toBe(409);
    scenarios.permissions={expected:'401/403, propiedad antes de replay; admin cancela ajena; sin PATCH o confirmación',observed:'comprobado'};
  });
  it('salida usa F-R, desactivación bloqueada y estado CONFIRMADA incompatible',async()=>{
    const p=await product(),created=await create(body([{productId:p.id,quantity:7}])),id=created.json().id,before=await balance(p.id);
    expect((await movement(p.id,4,'OUT')).statusCode).toBe(409);
    expect(await balance(p.id)).toEqual(before);
    expect((await request('PATCH','/api/products/'+p.id,{name:p.name,active:false,reason:'No desactivar con saldo'},operations)).statusCode).toBe(409);
    expect((await request('POST','/api/reservations/'+id+'/confirm',{reason:'Confirmación real de regresión'})).statusCode).toBe(200);
    expect((await cancel(id)).statusCode).toBe(409);
    expect(await balance(p.id)).toMatchObject({physical:3,reserved:0,available:3,movements:2,ledger:3});
    scenarios.stockAndState={expected:'no consumir reservado, no desactivar y no cancelar CONFIRMADA',observed:'comprobado con transición real; sin reescritura histórica'};
  });
  it('líneas/eventos inmutables y cabecera limitada con rol de ejecución',async()=>{
    for(const table of ['reservation_lines','reservation_events']){
      await expect(pool.query('UPDATE p12.'+table+' SET id=id WHERE false')).rejects.toMatchObject({code:'42501'});
      await expect(pool.query('DELETE FROM p12.'+table+' WHERE false')).rejects.toMatchObject({code:'42501'});
    }
    await expect(pool.query('DELETE FROM p12.reservations WHERE false')).rejects.toMatchObject({code:'42501'});
    await expect(pool.query('UPDATE p12.reservations SET created_by=created_by WHERE false')).rejects.toMatchObject({code:'42501'});
    const p=await product(),created=await create(body([{productId:p.id,quantity:1}])),id=created.json().id;
    await expect(pool.query('INSERT INTO p12.reservation_lines(id,reservation_id,product_id,quantity) VALUES($1,$2,$3,0)',[randomUUID(),id,p.id])).rejects.toMatchObject({code:'23514'});
    await expect(pool.query("UPDATE p12.reservations SET status='OTHER' WHERE id=$1",[id])).rejects.toMatchObject({code:'23514'});
    scenarios.databasePermissions={expected:'42501 en mutación histórica, 23514 en cantidad/estado inválidos',observed:'comprobado'};
  });
  it('lista y filtra con paginación limitada, consulta de equipo disponible a todos',async()=>{
    const p=await product(100),ids:string[]=[];
    for(let i=0;i<11;i++){const response=await create(body([{productId:p.id,quantity:1}]));expect(response.statusCode).toBe(201);ids.push(response.json().id);}
    expect((await cancel(ids[0]!)).statusCode).toBe(200);
    const first=await app.inject({url:'/api/reservations?scope=mine&status=ACTIVE&limit=10&page=1',headers:{cookie:sales.cookie}});
    const second=await app.inject({url:'/api/reservations?scope=mine&status=ACTIVE&limit=10&page=2',headers:{cookie:sales.cookie}});
    expect(first.statusCode).toBe(200);expect(first.json().items).toHaveLength(10);expect(first.json().hasNext).toBe(true);
    expect(second.json().items.length).toBeGreaterThan(0);
    expect(first.json().items.every((item:{createdBy:string;status:string})=>item.createdBy===sales.id&&item.status==='ACTIVE')).toBe(true);
    expect((await app.inject({url:'/api/reservations?scope=team&status=CANCELLED',headers:{cookie:operations.cookie}})).statusCode).toBe(200);
    expect((await app.inject({url:'/api/reservations?limit=999',headers:{cookie:sales.cookie}})).statusCode).toBe(400);
    scenarios.listing={expected:'filtros propias/equipo y estado; límite 10/20/50; páginas',observed:'comprobado'};
  });

  it('acepta 50 productos distintos y cantidad máxima con persistencia real',async()=>{
    const products=[];
    for(let i=0;i<50;i++)products.push(await product(i===0?1000000:1));
    const input=body(products.map((value,index)=>({productId:value.id,quantity:index===0?1000000:1})));
    const created=await create(input);expect(created.statusCode).toBe(201);expect(created.json().lines).toHaveLength(50);
    expect((await balance(products[0]!.id)).reserved).toBe(1000000);
    expect((await cancel(created.json().id)).statusCode).toBe(200);
    for(const value of products)expect((await balance(value.id)).reserved).toBe(0);
    scenarios.boundaries={expected:'50 líneas distintas y 1.000.000 unidades válidas; liberación exacta',observed:'comprobado en PostgreSQL'};
  });
  it('una restricción de reserva no se presenta como conflicto de SKU',async()=>{
    const p=await product(),input=body([{productId:p.id,quantity:1}],'FAULT_UNIQUE_RESERVATION'),key=randomUUID(),before=await counts();
    await owner.query("CREATE FUNCTION p12.test_reservation_constraint() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.reason='FAULT_UNIQUE_RESERVATION' THEN RAISE EXCEPTION 'controlled unique constraint' USING ERRCODE='23505',CONSTRAINT='reservation_one_terminal_event'; END IF; RETURN NEW; END $$");
    await owner.query('CREATE TRIGGER test_reservation_constraint BEFORE INSERT ON p12.reservation_events FOR EACH ROW EXECUTE FUNCTION p12.test_reservation_constraint()');
    try{
      const response=await create(input,key);expect(response.statusCode).toBe(409);expect(response.json().error.code).toBe('RESOURCE_CONFLICT');
      expect(response.body).not.toContain('SKU');expect(await counts()).toEqual(before);await noKey(key);
      expect((await balance(p.id)).reserved).toBe(0);
    }finally{
      await owner.query('DROP TRIGGER test_reservation_constraint ON p12.reservation_events');await owner.query('DROP FUNCTION p12.test_reservation_constraint()');
    }
    scenarios.constraintMapping={expected:'23505 de reserva → 409 RESOURCE_CONFLICT, sin referencia a SKU ni efectos',observed:'comprobado'};
  });

  it('conciliación preagregada detecta discrepancia y convive con movimientos y varias reservas',async()=>{
    const a=await product(),b=await product();
    expect((await movement(a.id,5)).statusCode).toBe(201);expect((await movement(a.id,1,'OUT')).statusCode).toBe(201);
    const first=await create(body([{productId:a.id,quantity:2},{productId:b.id,quantity:4}]));
    const second=await create(body([{productId:a.id,quantity:3}]));
    const cancelled=await create(body([{productId:a.id,quantity:4},{productId:b.id,quantity:1}]));
    expect(first.statusCode).toBe(201);expect(second.statusCode).toBe(201);expect(cancelled.statusCode).toBe(201);
    expect((await cancel(cancelled.json().id)).statusCode).toBe(200);
    const sql=await readFile('sql/reconcile.sql','utf8'),rows=await reconcile(pool,sql);
    assertReconciled(rows);
    expect(rows.find(row=>row.product_id===a.id)).toMatchObject({physical:'14',reserved:'5',available:'9',physical_ledger:'14',active_reserved:'5',reconciled:true});
    try{
      await owner.query('UPDATE p12.stock SET reserved=reserved+1 WHERE product_id=$1',[a.id]);
      const broken=await reconcile(pool,sql);
      expect(broken.find(row=>row.product_id===a.id)?.reconciled).toBe(false);
      expect(()=>assertReconciled(broken)).toThrow('Diferencias');
    }finally{await owner.query('UPDATE p12.stock SET reserved=reserved-1 WHERE product_id=$1',[a.id]);}
    assertReconciled(await reconcile(pool,sql));
    scenarios.reconciliation={expected:'preagregación sin multiplicar JOIN; F14/R5/D9; discrepancia detectada y comando falla',observed:'comprobado; discrepancia retirada en finally',products:rows.length};
  });
});
