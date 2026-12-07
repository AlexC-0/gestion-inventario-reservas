import { randomUUID } from 'node:crypto';
import { readFile,mkdir,writeFile } from 'node:fs/promises';
import { beforeAll,afterAll,describe,it,expect } from 'vitest';
import { makeDelivery3Harness,type Delivery3Harness } from './delivery3-fixtures.js';
import { reconcile,assertReconciled } from '../../apps/api/src/reconciliation.js';
describe('Entrega 3: confirmación y compensación en PostgreSQL',()=>{
 let h:Delivery3Harness;
 const evidence:Record<string,unknown>={};
 beforeAll(async()=>{h=await makeDelivery3Harness('inventory');});
 afterAll(async()=>{await mkdir('.local/evidence/delivery-4',{recursive:true});await writeFile('.local/evidence/delivery-4/inventory-new.json',JSON.stringify(evidence,null,2));await h.close();});
 const reason={reason:'Transición ficticia entrega 3'};
 const confirm=(id:string,key=randomUUID(),actor=h.sales)=>h.request('POST','/api/reservations/'+id+'/confirm',reason,actor,key);
 const cancel=(id:string)=>h.request('POST','/api/reservations/'+id+'/cancel',reason);
 const comp=(id:string,key=randomUUID(),actor=h.operations)=>h.request('POST','/api/movements/'+id+'/compensate',reason,actor,key);
 it('confirma todas las líneas, conserva D, registra enlaces y repite sin efectos con claves distintas',async()=>{
  const a=await h.product(),b=await h.product(20),r=await h.reserve([{productId:a.id,quantity:3},{productId:b.id,quantity:7}]);
  const key=randomUUID(),first=await confirm(r.id,key);expect(first.statusCode).toBe(200);
  expect(await h.balance(a.id)).toMatchObject({physical:7,reserved:0,available:7,movements:2,ledger:7});
  expect(await h.balance(b.id)).toMatchObject({physical:13,reserved:0,available:13,movements:2,ledger:13});
  const outputs=(await h.pool.query("SELECT * FROM p12.movements WHERE reservation_id=$1",[r.id])).rows;
  expect(outputs).toHaveLength(2);expect(outputs.every(x=>x.type==='OUT'&&x.origin==='CONFIRMATION'&&x.reservation_line_id&&x.actor_id===h.sales.id)).toBe(true);
  expect((await confirm(r.id,key)).json()).toEqual(first.json());
  expect((await confirm(r.id)).statusCode).toBe(200);
  expect((await h.pool.query('SELECT count(*)::int AS n FROM p12.movements WHERE reservation_id=$1',[r.id])).rows[0].n).toBe(2);
  expect((await cancel(r.id)).statusCode).toBe(409);
  expect((await h.pool.query("SELECT count(*)::int AS n FROM p12.reservation_events WHERE reservation_id=$1 AND type='CONFIRMED'",[r.id])).rows[0].n).toBe(1);
  evidence.multiline={reservation:r.id,outputs:outputs.map(x=>x.id),balances:[await h.balance(a.id),await h.balance(b.id)]};
 });
 it('rechaza canceladas, otros comerciales y Operaciones; exige motivo, CSRF, origen y clave',async()=>{
  const p=await h.product(),r=await h.reserve([{productId:p.id,quantity:2}]);
  expect((await confirm(r.id,randomUUID(),h.otherSales)).statusCode).toBe(403);
  expect((await confirm(r.id,randomUUID(),h.operations)).statusCode).toBe(403);
  const url='/api/reservations/'+r.id+'/confirm';
  expect((await h.request('POST',url,{reason:''})).statusCode).toBe(400);
  for(const headers of [
   {origin:h.origin,cookie:h.sales.cookie,'x-csrf-token':h.sales.csrf},
   {origin:h.origin,cookie:h.sales.cookie,'idempotency-key':randomUUID()},
   {origin:'https://invalid.example',cookie:h.sales.cookie,'x-csrf-token':h.sales.csrf,'idempotency-key':randomUUID()},
  ])expect((await h.app.inject({method:'POST',url,headers,payload:reason})).statusCode).toBeGreaterThanOrEqual(400);
  expect((await cancel(r.id)).statusCode).toBe(200);expect((await confirm(r.id)).statusCode).toBe(409);
  evidence.confirmPermissions='comprobado';
 });
 it('dos confirmaciones con claves distintas se solapan y producen una sola salida',async()=>{
  const p=await h.product(),r=await h.reserve([{productId:p.id,quantity:4}]);
  const race=await h.gatedStock([p.id],()=>[confirm(r.id),confirm(r.id)]);
  expect(race.responses.map(x=>x.statusCode)).toEqual([200,200]);
  expect(await h.balance(p.id)).toMatchObject({physical:6,reserved:0,movements:2});
  evidence.doubleConfirm={waits:race.observed,status:race.responses.map(x=>x.statusCode)};
 });
 it('confirmaciones con la misma clave esperan la reclamación y conservan replay tras reiniciar API',async()=>{
  const p=await h.product(),r=await h.reserve([{productId:p.id,quantity:3}]),key=randomUUID();
  const race=await h.gatedStock([p.id],()=>[confirm(r.id,key),confirm(r.id,key)]);
  expect(race.responses.map(x=>x.statusCode)).toEqual([200,200]);expect(race.responses[0]!.json()).toEqual(race.responses[1]!.json());
  await h.restart();expect((await confirm(r.id,key)).json()).toEqual(race.responses[0]!.json());
  expect(await h.balance(p.id)).toMatchObject({physical:7,reserved:0,available:7,movements:2});
  const mismatch=await h.request('POST','/api/reservations/'+r.id+'/confirm',{reason:'Otro motivo'},h.sales,key);
  expect(mismatch.statusCode).toBe(409);evidence.sameKeyConfirm={waits:race.observed,restart:true};
 });
 it('confirmar contra cancelar tiene un único terminal bajo espera nativa',async()=>{
  for(let i=0;i<2;i++){
   const p=await h.product(),r=await h.reserve([{productId:p.id,quantity:4}]);
   const race=await h.gatedStock([p.id],()=>i?[cancel(r.id),confirm(r.id)]:[confirm(r.id),cancel(r.id)]);
   expect(race.responses.map(x=>x.statusCode).sort()).toEqual([200,409]);
   const state=(await h.pool.query('SELECT status FROM p12.reservations WHERE id=$1',[r.id])).rows[0].status;
   expect(await h.balance(p.id)).toMatchObject({physical:state==='CONFIRMED'?6:10,reserved:0,movements:state==='CONFIRMED'?2:1});
   evidence['confirmCancel'+i]={waits:race.observed,state,status:race.responses.map(x=>x.statusCode)};
  }
 });
 it('fallo en segunda salida revierte F, R, cabecera, libro, evento y clave',async()=>{
  const a=await h.product(),b=await h.product(),r=await h.reserve([{productId:a.id,quantity:2},{productId:b.id,quantity:3}]);
  const last=[a.id,b.id].sort()[1]!,key=randomUUID();
  await h.owner.query("CREATE FUNCTION p12.d3_fail_confirmation() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.origin='CONFIRMATION' AND NEW.product_id='"+last+"'::uuid THEN RAISE EXCEPTION 'fallo ficticio'; END IF; RETURN NEW; END $$");
  await h.owner.query('CREATE TRIGGER d3_fail_confirmation BEFORE INSERT ON p12.movements FOR EACH ROW EXECUTE FUNCTION p12.d3_fail_confirmation()');
  try{
   expect((await confirm(r.id,key)).statusCode).toBe(500);
   expect(await h.balance(a.id)).toMatchObject({physical:10,reserved:2,movements:1});expect(await h.balance(b.id)).toMatchObject({physical:10,reserved:3,movements:1});
   expect((await h.pool.query('SELECT status FROM p12.reservations WHERE id=$1',[r.id])).rows[0].status).toBe('ACTIVE');
   expect((await h.pool.query('SELECT * FROM p12.operations WHERE actor_id=$1 AND key=$2',[h.sales.id,key])).rowCount).toBe(0);
  }finally{await h.owner.query('DROP TRIGGER d3_fail_confirmation ON p12.movements');await h.owner.query('DROP FUNCTION p12.d3_fail_confirmation()');}
  expect((await confirm(r.id,key)).statusCode).toBe(200);evidence.confirmRollback='comprobado; trigger retirado';
 });
 it('compensa una salida confirmada sin reabrir reserva; preserva original y replay',async()=>{
  const p=await h.product(),r=await h.reserve([{productId:p.id,quantity:3}]);expect((await confirm(r.id,randomUUID(),h.admin)).statusCode).toBe(200);
  const original=(await h.pool.query('SELECT * FROM p12.movements WHERE reservation_id=$1',[r.id])).rows[0],key=randomUUID();
  const first=await comp(original.id,key);expect(first.statusCode).toBe(201);
  expect(first.json()).toMatchObject({type:'IN',quantity:3,delta:3,origin:'COMPENSATION',originalMovementId:original.id});
  expect((await comp(original.id,key)).json()).toEqual(first.json());expect((await comp(original.id)).statusCode).toBe(409);
  expect((await comp(first.json().id)).statusCode).toBe(409);
  expect((await h.pool.query('SELECT * FROM p12.movements WHERE id=$1',[original.id])).rows[0]).toEqual(original);
  expect(await h.balance(p.id)).toMatchObject({physical:10,reserved:0,movements:3});
  expect((await h.get('/api/reservations/'+r.id)).json().status).toBe('CONFIRMED');
  expect((await cancel(r.id)).statusCode).toBe(409);expect((await confirm(r.id)).statusCode).toBe(200);
  evidence.confirmedCompensation={original:original.id,compensation:first.json().id,state:'CONFIRMED'};
 });
 it('compensación negativa respeta D y permisos; fallo no conserva clave',async()=>{
  const p=await h.product(),r=await h.reserve([{productId:p.id,quantity:1}]),key=randomUUID();
  expect((await comp(p.movementId,key)).statusCode).toBe(409);
  expect((await comp(p.movementId,randomUUID(),h.sales)).statusCode).toBe(403);
  expect((await h.request('POST','/api/movements/'+p.movementId+'/compensate',{...reason,quantity:1},h.operations)).statusCode).toBe(400);
  await cancel(r.id);expect((await comp(p.movementId,key)).statusCode).toBe(201);
  expect(await h.balance(p.id)).toMatchObject({physical:0,reserved:0,movements:2});evidence.negativeCompensation='comprobado';
 });
 it('compensa salida manual; rechaza inactivo y exceso físico; la clave exige la misma solicitud',async()=>{
  const p=await h.product();
  const out=await h.request('POST','/api/products/'+p.id+'/movements',{type:'OUT',quantity:2,reason:'Salida ficticia'},h.operations);
  expect(out.statusCode).toBe(201);const key=randomUUID();
  const corrected=await comp(out.json().id,key);expect(corrected.statusCode).toBe(201);
  expect(await h.balance(p.id)).toMatchObject({physical:10,reserved:0,movements:3});
  expect((await h.request('POST','/api/movements/'+out.json().id+'/compensate',{reason:'Otro motivo'},h.operations,key)).statusCode).toBe(409);
  const inactive=await h.product();
  const exit=await h.request('POST','/api/products/'+inactive.id+'/movements',{type:'OUT',quantity:10,reason:'Vaciado ficticio'},h.operations);
  expect((await h.request('PATCH','/api/products/'+inactive.id,{name:inactive.name,active:false,reason:'Fixture inactivo'},h.operations)).statusCode).toBe(200);
  expect((await comp(exit.json().id)).statusCode).toBe(409);
  expect((await h.request('PATCH','/api/products/'+inactive.id,{name:inactive.name,active:true,reason:'Reactivación ficticia'},h.operations)).statusCode).toBe(200);
  expect((await comp(exit.json().id)).statusCode).toBe(201);
  const limit=await h.product();
  const minus=await h.request('POST','/api/products/'+limit.id+'/movements',{type:'OUT',quantity:1,reason:'Frontera ficticia'},h.operations);
  const before=await h.balance(limit.id);
  try{
   await h.owner.query('UPDATE p12.stock SET physical=1000000000 WHERE product_id=$1',[limit.id]);
   expect((await comp(minus.json().id)).statusCode).toBe(409);
   expect((await h.balance(limit.id)).physical).toBe(1000000000);
  }finally{await h.owner.query('UPDATE p12.stock SET physical=$2 WHERE product_id=$1',[limit.id,before.physical]);}
  expect(await h.balance(limit.id)).toEqual(before);evidence.compensationBoundaries='salida manual, inactivo, máximo físico y conflicto de cuerpo comprobados';
 });
 it('dos compensaciones del mismo original se solapan, una gana y otra recibe 409',async()=>{
  const p=await h.product();
  const race=await h.gatedStock([p.id],()=>[comp(p.movementId),comp(p.movementId)]);
  expect(race.responses.map(x=>x.statusCode).sort()).toEqual([201,409]);expect(await h.balance(p.id)).toMatchObject({physical:0,movements:2});
  evidence.compensationRace={waits:race.observed,status:race.responses.map(x=>x.statusCode)};
 });
 it('compensación revierte saldo, nuevo movimiento y clave si falla el libro',async()=>{
  const p=await h.product(),key=randomUUID();
  await h.owner.query("CREATE FUNCTION p12.d3_fail_comp() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.origin='COMPENSATION' THEN RAISE EXCEPTION 'fallo ficticio'; END IF; RETURN NEW; END $$");
  await h.owner.query('CREATE TRIGGER d3_fail_comp BEFORE INSERT ON p12.movements FOR EACH ROW EXECUTE FUNCTION p12.d3_fail_comp()');
  try{expect((await comp(p.movementId,key)).statusCode).toBe(500);expect(await h.balance(p.id)).toMatchObject({physical:10,movements:1});
   expect((await h.pool.query('SELECT * FROM p12.operations WHERE actor_id=$1 AND key=$2',[h.operations.id,key])).rowCount).toBe(0);
  }finally{await h.owner.query('DROP TRIGGER d3_fail_comp ON p12.movements');await h.owner.query('DROP FUNCTION p12.d3_fail_comp()');}
  expect((await comp(p.movementId,key)).statusCode).toBe(201);evidence.compensationRollback='comprobado; trigger retirado';
 });
 it('detecta saldo y traza incorrectos en snapshot; API limita acceso y recuperación devuelve cero diferencias',async()=>{
  const sql=await readFile('sql/reconcile.sql','utf8'),p=await h.product(),r=await h.reserve([{productId:p.id,quantity:1}]);await confirm(r.id);
  assertReconciled(await reconcile(h.pool,sql));
  const client=await h.owner.connect();
  try{
   await client.query('BEGIN');
   await client.query("UPDATE p12.movements SET delta=-2,quantity=2 WHERE false"); // Ninguna mutación histórica efectiva.
   await client.query('UPDATE p12.stock SET physical=physical+1 WHERE product_id=$1',[p.id]);
   await client.query("UPDATE p12.reservation_events SET reason='Diferencia ficticia reversible' WHERE reservation_id=$1 AND type='CONFIRMED'",[r.id]);
   const results=await client.query(sql.replace('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;','').replace('COMMIT;',''));
   const rows=(results as unknown as {rows:Record<string,unknown>[]}[]).flatMap(x=>x.rows);
   expect(rows.some(x=>x.product_id===p.id&&x.reconciled===false)).toBe(true);
   expect(rows.some(x=>x.code==='RESERVATION_EVENTS')).toBe(true);
  }finally{await client.query('ROLLBACK');client.release();}
  expect((await h.get('/api/reconciliation',h.sales)).statusCode).toBe(403);
  const result=await h.get('/api/reconciliation',h.operations);expect(result.statusCode).toBe(200);expect(result.json().summary.reconciled).toBe(true);
  evidence.reconciliation={summary:result.json().summary,snapshot:'REPEATABLE READ READ ONLY'};
 });
 it('reinicio conserva respuestas y SQL protege referencias y auditoría',async()=>{
  const p=await h.product(),key=randomUUID(),first=await comp(p.movementId,key);
  await h.restart();expect((await comp(p.movementId,key)).json()).toEqual(first.json());
  for(const table of ['movements','access_audit']){
   await expect(h.pool.query('UPDATE p12.'+table+' SET id=id WHERE false')).rejects.toMatchObject({code:'42501'});
   await expect(h.pool.query('DELETE FROM p12.'+table+' WHERE false')).rejects.toMatchObject({code:'42501'});
  }
  const other=await h.product(),r=await h.reserve([{productId:other.id,quantity:1}]);expect((await confirm(r.id)).statusCode).toBe(200);
  const output=(await h.pool.query('SELECT * FROM p12.movements WHERE reservation_id=$1',[r.id])).rows[0];
  const client=await h.pool.connect();
  const rejected:Record<string,string>[]=[];
  try{
   await client.query('BEGIN');
   const operationId=randomUUID();
   await client.query('INSERT INTO p12.operations(id,actor_id,key,fingerprint,response) VALUES($1,$2,$3,$4,$5)',[operationId,h.operations.id,randomUUID(),'0'.repeat(64),'{}']);
   async function rejects(sql:string,params:unknown[],code:string,constraint?:string){
    await client.query('SAVEPOINT constraint_probe');
    try{await expect(client.query(sql,params)).rejects.toMatchObject({code,...(constraint?{constraint}:{})});rejected.push({code,constraint:constraint??'CHECK'});}
    finally{await client.query('ROLLBACK TO SAVEPOINT constraint_probe');await client.query('RELEASE SAVEPOINT constraint_probe');}
   }
   const insert="INSERT INTO p12.movements(id,product_id,actor_id,operation_id,type,quantity,delta,reason,origin,reservation_id,reservation_line_id,original_movement_id) VALUES($1,$2,$3,$4,$5,$6,$7,'Fixture SQL',$8,$9,$10,$11)";
   await rejects(insert,[randomUUID(),p.id,h.operations.id,operationId,'OUT',10,-10,'COMPENSATION',null,null,p.movementId],'23505','movement_one_compensation');
   await rejects(insert,[randomUUID(),other.id,h.operations.id,operationId,'OUT',1,-1,'CONFIRMATION',r.id,output.reservation_line_id,null],'23505','movement_one_confirmation');
   await rejects(insert,[randomUUID(),other.id,h.operations.id,operationId,'OUT',1,-1,'CONFIRMATION',r.id,randomUUID(),null],'23503','confirmation_line_reference');
   await rejects(insert,[randomUUID(),p.id,h.operations.id,operationId,'OUT',1,-1,'COMPENSATION',null,null,output.id],'23503','compensation_original_reference');
   await rejects(insert,[randomUUID(),other.id,h.operations.id,operationId,'OUT',1,-1,'MANUAL',r.id,null,null],'23514','movement_source');
   const active=await h.reserve([{productId:other.id,quantity:1}]);
   await rejects("UPDATE p12.reservations SET status='CONFIRMED' WHERE id=$1",[active.id],'23514','reservation_confirmation_metadata');
  }finally{await client.query('ROLLBACK');client.release();}
  evidence.restartAndPermissions={result:'comprobado',databaseConstraints:rejected};

 });
});
