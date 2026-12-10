import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { expect } from 'vitest';
import type { FastifyInstance,LightMyRequestResponse } from 'fastify';
import { createPool } from '../../apps/api/src/db.js';
import { buildApp } from '../../apps/api/src/app.js';
import { required } from '../../apps/api/src/config.js';
import { hashPassword } from '../../apps/api/src/auth/password.js';
import { guardTestDatabase } from '../../scripts/test-database.js';
import type { Role } from '../../apps/api/src/auth/session.js';
export interface TestSession {id:string;username:string;role:Role;cookie:string;csrf:string;}
export async function makeInventoryHarness(label:string) {
 const raw=required('TEST_DATABASE_URL'),ownerRaw=required('TEST_MIGRATION_DATABASE_URL');
 const name='inventory-test-'+label;
 const pool=createPool(raw,name),owner=createPool(ownerRaw,name+'-owner'),observer=createPool(raw,name+'-observer');
 await guardTestDatabase(pool,raw);await guardTestDatabase(owner,ownerRaw);
 const origin='http://localhost:3000',config={databaseUrl:raw,origins:[origin],secureCookie:false,sessionTtlSeconds:3600};
 let app=await buildApp(config,pool),loginNumber=0;
 const ownedIds:string[]=[];
 async function login(username:string,password=required('DEMO_ADMIN_PASSWORD'),instance=app) {
  // Cada cliente de fixture tiene una dirección distinta; el límite de login se comprueba por separado.
  const response=await instance.inject({method:'POST',url:'/api/login',remoteAddress:'127.0.10.'+(++loginNumber%200+1),headers:{origin},payload:{username,password}});
  if(response.statusCode!==200)return {response,session:null};
  const cookie=String(response.headers['set-cookie']).split(';')[0]!;
  const read=await instance.inject({url:'/api/session',headers:{cookie}});
  const data=read.json<{csrfToken:string;user:{id:string;username:string;role:Role}}>();
  return {response,session:{...data.user,cookie,csrf:data.csrfToken} as TestSession};
 }
 async function fixture(role:Role) {
  const id=randomUUID(),username='warehouse-'+label+'-'+role.toLowerCase()+'-'+randomUUID();
  await owner.query('INSERT INTO p12.users(id,username,display_name,role,password_hash) VALUES($1,$2,$3,$4,$5)',
   [id,username,'Cuenta ficticia '+role,role,await hashPassword(required('DEMO_ADMIN_PASSWORD'))]);
  ownedIds.push(id);
  const result=await login(username);expect(result.response.statusCode).toBe(200);
  return result.session!;
 }
 const operations=await fixture('OPERATIONS'),sales=await fixture('SALES'),otherSales=await fixture('SALES'),admin=await fixture('ADMIN');
 async function request(method:'POST'|'PATCH',url:string,payload:unknown,session:TestSession=sales,key=randomUUID(),instance:FastifyInstance=app):Promise<LightMyRequestResponse>{
  return instance.inject({method,url,payload:JSON.stringify(payload),headers:{'content-type':'application/json',origin,cookie:session.cookie,'x-csrf-token':session.csrf,'idempotency-key':key}});
 }
 async function get(url:string,session=sales,instance=app){return instance.inject({url,headers:{cookie:session.cookie}});}
 async function product(quantity=10){
  const created=await request('POST','/api/products',{sku:'ALM-'+randomUUID(),name:'Producto ficticio de almacén',reason:'Fixture aislado'},operations);
  expect(created.statusCode).toBe(201);const data=created.json<{id:string;name:string}>();
  let movementId='';
  if(quantity){const moved=await request('POST','/api/products/'+data.id+'/movements',{type:'IN',quantity,reason:'Entrada ficticia'},operations);expect(moved.statusCode).toBe(201);movementId=moved.json().id;}
  return {...data,movementId};
 }
 async function reserve(lines:{productId:string;quantity:number}[],actor=sales){
  const response=await request('POST','/api/reservations',{reason:'Reserva ficticia '+randomUUID(),lines},actor);
  expect(response.statusCode).toBe(201);return response.json<{id:string}>();
 }
 async function balance(id:string){
  const row=(await pool.query('SELECT physical::int,reserved::int,(physical-reserved)::int AS available FROM p12.stock WHERE product_id=$1',[id])).rows[0];
  const book=(await pool.query('SELECT count(*)::int AS movements,COALESCE(sum(delta),0)::int AS ledger FROM p12.movements WHERE product_id=$1',[id])).rows[0];
  return {...row,...book};
 }
 async function waits(minimum:number,names=[name]){
  let rows:Record<string,unknown>[];const deadline=Date.now()+1800;
  do{
   rows=(await observer.query("SELECT pid,application_name,wait_event_type,wait_event,pg_blocking_pids(pid) AS blockers,query LIKE '%pg_advisory_xact_lock%' AS access_guard FROM pg_stat_activity WHERE datname=current_database() AND application_name=ANY($1::text[]) AND wait_event_type='Lock'",[names])).rows;
   if(rows.length>=minimum)return rows;
   await delay(15);
  }while(Date.now()<deadline);
  throw new Error('No se observó el solapamiento nativo esperado: '+rows.length);
 }
 async function gatedStock(ids:string[],start:()=>Promise<LightMyRequestResponse>[]){
  const gate=await owner.connect();let requests:Promise<LightMyRequestResponse>[]|undefined;let observed:Record<string,unknown>[];
  try{
   await gate.query('BEGIN');await gate.query('SELECT * FROM p12.stock WHERE product_id=ANY($1::uuid[]) ORDER BY product_id FOR UPDATE',[ids]);
   requests=start();observed=await waits(2);
  }finally{await gate.query('ROLLBACK');gate.release();if(requests)await Promise.allSettled(requests);}
  return {responses:await Promise.all(requests!),observed};
 }
 return {get app(){return app;},pool,owner,observer,raw,config,name,origin,operations,sales,otherSales,admin,login,fixture,request,get,product,reserve,balance,waits,gatedStock,
  track:(id:string)=>{ownedIds.push(id);},
  restart:async()=>{await app.close();app=await buildApp(config,pool);},
  close:async()=>{
   await app.close();
   if(ownedIds.length){await owner.query('UPDATE p12.users SET active=false WHERE id=ANY($1::uuid[])',[ownedIds]);await owner.query('DELETE FROM p12.sessions WHERE user_id=ANY($1::uuid[])',[ownedIds]);}
   await pool.end();await owner.end();await observer.end();
  }};
}
export type InventoryHarness=Awaited<ReturnType<typeof makeInventoryHarness>>;
