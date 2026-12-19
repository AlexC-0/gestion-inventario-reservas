import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { ownerPassword } from '../../scripts/visitors/credentials.js';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { buildVisitors } from '../../apps/api/src/visitors/app.js';
import { readVisitorConfig, visitorConfig, visitorPools } from '../../apps/api/src/visitors/config.js';
import { verifyVisitorDatabase } from '../../apps/api/src/visitors/identity.js';
import { assertReconciled, reconcile, reconciliationSummary } from '../../apps/api/src/reconciliation.js';
import { seedVisitors } from '../../scripts/visitors/migrate.js';
import type { Product } from '../../apps/api/src/inventory/service.js';

const config={...readVisitorConfig('trial'),lazy:false};
const owners=visitorPools(config,ownerPassword(config)), pools=visitorPools(config), other=visitorPools(config);
type Server=Awaited<ReturnType<typeof buildVisitors>>;
type Visit={cookie:string;csrf:string;id:string};
let app:Server, second:Server;
const origin=config.origin, sql=readFileSync('sql/reconcile.sql','utf8');
const read=(v:Visit,path:string,server=app)=>server.inject({method:'GET',url:'/api/'+path,headers:{cookie:v.cookie}});
const write=(v:Visit,path:string,payload:object={},key:string=randomUUID(),server=app)=>server.inject({
  method:'POST',url:'/api/'+path,payload,headers:{origin,cookie:v.cookie,'x-csrf-token':v.csrf,'idempotency-key':key},
});
const start=(server=app)=>server.inject({method:'POST',url:'/api/demo/start',payload:{},headers:{origin}});
async function session(response:Awaited<ReturnType<typeof start>>,server=app):Promise<Visit> {
  expect(response.statusCode).toBe(200);
  const cookie=String(response.headers['set-cookie']).split(';')[0]!;
  expect(response.headers['set-cookie']).toMatch(/HttpOnly; SameSite=Strict/);
  const res=await server.inject({method:'GET',url:'/api/session',headers:{cookie}});
  expect(res.statusCode).toBe(200);
  const {csrfToken,user,visit}=res.json();
  expect(user.role).toBe('SALES');
  expect(visit.remaining).toBeGreaterThan(0);
  return {cookie,csrf:csrfToken,id:user.id};
}
const enter=async()=>session(await start());
async function catalog(visitor:Visit) {
  const res=await read(visitor,'products');
  expect(res.statusCode).toBe(200);
  return res.json<{products:Product[]}>().products;
}
const stock=async(v:Visit)=>(await catalog(v))[0]!;
const history=async(v:Visit,product:Product)=>(await read(v,'products/'+product.id+'/history')).json().items;
const reservations=async(v:Visit)=>(await read(v,'reservations')).json().items;
const line=(product:Product,quantity:number)=>({productId:product.id,quantity});
const body=(...lines:ReturnType<typeof line>[])=>({reason:'Preparar envío',lines});
const initial={physical:10,reserved:0,available:10};
const held={physical:10,reserved:3,available:7};
const consumed={physical:7,reserved:0,available:7};
async function checkBooks() {
  for(const pool of pools) {
    const rows=await reconcile(pool,sql);
    assertReconciled(rows);
    expect(reconciliationSummary(rows)).toEqual({products:6,differences:0,reconciled:true});
  }
}
async function restoreTests() {
  for(const [index,owner] of owners.entries())
    await verifyVisitorDatabase(owner,config,config.databases[index]!,true);
  for(const owner of owners) await owner.query("SELECT visitor.cycle('restore',NULL,NULL,NULL,NULL)");
}
beforeAll(async()=>{
  for(const [index,pool] of pools.entries())
    await verifyVisitorDatabase(pool,config,config.databases[index]!);
  app=await buildVisitors(config,pools);
  second=await buildVisitors(config,other);
});
beforeEach(restoreTests);
afterAll(async()=>{
  try {
    await app?.close();
    await second?.close();
    if(app && second) await restoreTests();
  } finally { await Promise.all([...pools,...other,...owners].map(pool=>pool.end())); }
});

describe('Plazas de visitantes en PostgreSQL',()=>{
  it('detiene el arranque cruzado y rechaza restaurar con un marcador incoherente',async()=>{
    await expect(buildVisitors(config,[...pools].reverse())).rejects.toThrow('Destino');
    await expect(buildVisitors(config,owners)).rejects.toThrow('Destino');
    const installation=randomUUID().replaceAll('-','');
    const otherCluster={...config,installation,marker:'inventory:trial:'+installation};
    await expect(verifyVisitorDatabase(pools[0]!,otherCluster,config.databases[0]!)).rejects.toThrow('Destino');
    const client=await owners[0]!.connect();
    try {
      await client.query('BEGIN');
      if(config.container) {
        const {rows:[result]}=await client.query("SELECT visitor.server_matches('trial',$1) AS valid, visitor.server_matches('trial',$2) AS foreign_cluster",
          [config.installation,installation]);
        expect(result).toEqual({valid:true,foreign_cluster:false});
      }
      await client.query("UPDATE p12.resource_identity SET installation='invalida'");
      await expect(client.query("SELECT visitor.cycle('restore',NULL,NULL,NULL,NULL)")).rejects.toThrow('Escenario no autorizado');
    } finally {await client.query('ROLLBACK');client.release();}
    await checkBooks();
  });
  it('limita la admisión, exige el origen exacto y protege la cookie en HTTPS',async()=>{
    const secureOrigin='https://demo.example.invalid';
    const server=await buildVisitors({...config,origin:secureOrigin,secure:true},other);
    try {
      expect((await start(server)).statusCode).toBe(403);
      const request=()=>server.inject({method:'POST',url:'/api/demo/start',payload:{},headers:{origin:secureOrigin}});
      const first=await request();
      expect(first.statusCode).toBe(200);
      expect(first.headers['set-cookie']).toMatch(/Secure/);
      expect(first.headers['access-control-allow-origin']).toBeUndefined();
      for(let i=0;i<10;i++) await request();
      expect((await request()).statusCode).toBe(429);
    } finally {await server.close();}
  });
  it('asigna dos plazas entre instancias, limita la tercera y aísla catálogo, libro, claves y reservas',async()=>{
    const [a,b]=await Promise.all([start(),start(second)]).then(results=>Promise.all(results.map(response=>session(response))));
    expect(a!.id).not.toBe(b!.id);
    const full=await start();
    expect(full.statusCode).toBe(503);
    expect(full.json().error.code).toBe('DEMO_FULL');
    const first=await stock(a!), next=await stock(b!);
    expect(first).toMatchObject(initial);
    expect(next).toMatchObject(initial);
    expect(first.id).not.toBe(next.id);
    expect((await read(b!,'products/'+first.id)).statusCode).toBe(404);
    const key=randomUUID();
    const res=await write(a!,'reservations',body(line(first,3)),key);
    expect(res.statusCode).toBe(201);
    expect(await stock(a!)).toMatchObject(held);
    const id=res.json().id;
    const url='reservations/'+id+'/confirm';
    const confirm=await write(a!,url,{reason:'Enviado'},'shipment',second);
    expect(confirm.statusCode).toBe(200);
    expect(await stock(a!)).toMatchObject(consumed);
    const repeated=await write(a!,url,{reason:'Enviado'},'shipment');
    expect(repeated.headers['idempotency-replayed']).toBe('true');
    expect(repeated.json()).toEqual(confirm.json());
    expect(await history(a!,first)).toHaveLength(2);
    expect(await stock(b!)).toEqual(next);
    expect(await history(b!,next)).toHaveLength(1);
    expect(await reservations(b!)).toEqual([]);
    expect((await read(b!,'reservations/'+id)).statusCode).toBe(404);
    expect((await write(b!,url,{reason:'Ajena'})).statusCode).toBe(404);
    const own=await write(b!,'reservations',body(line(next,3)),key);
    expect(own.statusCode).toBe(201);
    expect(own.json().id).not.toBe(id);
    expect((await write(b!,'reservations/'+own.json().id+'/cancel',{reason:'Cambio de pedido'})).statusCode).toBe(200);
    expect(await stock(b!)).toMatchObject(initial);
    expect(await stock(a!)).toMatchObject(consumed);
    await checkBooks();
  });
  it('rechaza cantidades y duplicados, revierte la multilínea inválida y confirma la válida una sola vez',async()=>{
    const a=await enter(), [p,q]=await catalog(a);
    for(const n of [0,1.5,-1,1000001])
      expect((await write(a,'reservations',body(line(p!,n)))).statusCode).toBe(400);
    expect((await write(a,'reservations',body(line(p!,1),{productId:p!.id.toUpperCase(),quantity:1}))).statusCode).toBe(400);
    expect((await write(a,'reservations',body(line(p!,11)))).json().error.code).toBe('INSUFFICIENT_STOCK');
    const key=randomUUID();
    expect((await write(a,'reservations',body(line(p!,3),line(q!,3)),key)).statusCode).toBe(409);
    expect(await reservations(a)).toEqual([]);
    expect((await catalog(a)).slice(0,2)).toEqual([p,q]);
    const created=await write(a,'reservations',body(line(q!,2),line(p!,3)),key);
    expect(created.statusCode).toBe(201);
    const repeat=await write(a,'reservations',body(line(p!,3),line(q!,2)),key);
    expect(repeat.headers['idempotency-replayed']).toBe('true');
    expect(repeat.json().id).toBe(created.json().id);
    expect((await write(a,'reservations',body(line(p!,2)),key)).statusCode).toBe(409);
    const path='reservations/'+created.json().id;
    const result=await write(a,path+'/confirm',{reason:'Salida de almacén'});
    expect(result.json().movements).toHaveLength(2);
    expect((await write(a,path+'/cancel',{reason:'Cambio'})).statusCode).toBe(409);
    expect(await stock(a)).toMatchObject(consumed);
    expect((await catalog(a))[1]).toMatchObject({physical:0,reserved:0,available:0});
    await checkBooks();
  });
  it('coordina dos reservas de siete sobre diez y conserva la visita tras reiniciar la API',async()=>{
    const a=await enter(), product=await stock(a);
    const order=body(line(product,7));
    const results=await Promise.all([write(a,'reservations',order),write(a,'reservations',order,randomUUID(),second)]);
    expect(results.map(r=>r.statusCode).sort()).toEqual([201,409]);
    await app.close();
    app=await buildVisitors(config,pools);
    expect((await read(a,'session')).json().user.id).toBe(a.id);
    expect(await stock(a)).toMatchObject({physical:10,reserved:7,available:3});
    expect(await reservations(a)).toHaveLength(1);
    await checkBooks();
  });
  it('protege origen, CSRF, rol vigente, credenciales, rutas de administración y permisos SQL',async()=>{
    expect((await app.inject({method:'POST',url:'/api/demo/start',payload:{}})).statusCode).toBe(403);
    expect((await app.inject({method:'POST',url:'/api/demo/start',headers:{origin},payload:{slot:'a'}})).statusCode).toBe(400);
    const a=await enter(), product=await stock(a);
    expect((await write({...a,csrf:''},'demo/reset')).statusCode).toBe(403);
    expect((await read({...a,cookie:'p12_session='+a.cookie.split('=')[1]},'products')).statusCode).toBe(401);
    expect((await read(a,'reservations?scope=team')).statusCode).toBe(400);
    for(const path of ['users','reconciliation','users/'+a.id+'/audit'])
      expect((await read(a,path)).statusCode).toBe(404);
    for(const path of ['login','products','users','users/'+a.id+'/password','products/'+product.id+'/movements','movements/'+product.id+'/compensate'])
      expect((await write(a,path)).statusCode).toBe(404);
    expect((await app.inject({method:'PATCH',url:'/api/users/'+a.id,headers:{origin,cookie:a.cookie,'x-csrf-token':a.csrf},payload:{role:'ADMIN'}})).statusCode).toBe(404);
    for(const table of ['movements','catalog_audit','reservation_events','reservation_lines','access_audit','resource_identity']) {
      const row=(await pools[0]!.query("SELECT has_table_privilege($1,'DELETE,TRUNCATE') OR has_any_column_privilege($1,'UPDATE') AS mutable",['p12.'+table])).rows[0];
      expect(row.mutable).toBe(false);
    }
    await expect(pools[0]!.query("SELECT visitor.cycle('restore',NULL,NULL,NULL,NULL)")).rejects.toThrow();
    const order=body(line(product,1));
    expect((await write(a,'reservations',order,'one')).statusCode).toBe(201);
    await owners[0]!.query("UPDATE p12.users SET role='OPERATIONS' WHERE id=$1",[a.id]);
    expect((await write(a,'reservations',order,'one')).statusCode).toBe(401);
  });
  it('repite la carga sin tocar actividad y reinicia únicamente su plaza, invalidando la cookie anterior',async()=>{
    const a=await enter(), b=await enter();
    for(const v of [a,b]) await write(v,'reservations',body(line(await stock(v),3)),'same');
    await seedVisitors(owners[0]!,config,config.databases[0]!);
    expect(await stock(a)).toMatchObject(held);
    const fresh=await session(await write(a,'demo/reset'));
    expect(fresh.id).not.toBe(a.id);
    expect((await app.inject({url:'/api/products',headers:{cookie:fresh.cookie,'x-visitor-id':a.id}})).statusCode).toBe(401);
    expect((await read(a,'session')).statusCode).toBe(401);
    expect(await reservations(fresh)).toEqual([]);
    expect(await stock(fresh)).toMatchObject(initial);
    expect(await stock(b)).toMatchObject(held);
    expect((await write(fresh,'reservations',body(line(await stock(fresh),2)),'same')).statusCode).toBe(201);
    expect((await write(fresh,'logout')).statusCode).toBe(200);
    expect((await read(fresh,'products')).statusCode).toBe(401);
    const next=await enter();
    expect(await stock(next)).toMatchObject(initial);
    expect(await reservations(next)).toEqual([]);
    expect(await history(next,await stock(next))).toHaveLength(1);
    expect((await pools[0]!.query("SELECT FROM p12.operations WHERE key='same'")).rowCount).toBe(0);
    await checkBooks();
  });
  it('una petición antigua en espera no puede leer ni cambiar la plaza reasignada',async()=>{
    const a=await enter(), product=await stock(a);
    const lock=await owners[0]!.connect();
    try {
      await lock.query('BEGIN');
      await lock.query('SELECT pg_advisory_xact_lock(64310,1)');
      const pending=write(a,'reservations',body(line(product,3))).then(r=>r.statusCode);
      let waiting=0;
      for(let i=0;i<80 && !waiting;i++) {
        waiting=(await lock.query("SELECT FROM pg_locks WHERE locktype='advisory' AND classid=64310 AND NOT granted AND database=(SELECT oid FROM pg_database WHERE datname=current_database())")).rowCount!;
        if(!waiting) await delay(15);
      }
      expect(waiting).toBeGreaterThan(0);
      await lock.query("SELECT visitor.cycle('restore',NULL,NULL,NULL,NULL)");
      await lock.query('COMMIT');
      expect(await pending).toBe(401);
    } finally {await lock.query('ROLLBACK');lock.release();}
    const fresh=await enter();
    expect(await stock(fresh)).toMatchObject(initial);
    expect(await reservations(fresh)).toEqual([]);
  });
  it('caduca por reloj SQL, recupera una plaza ocupada tras interrupción y conserva la otra',async()=>{
    const a=await enter(), b=await enter();
    await write(a,'reservations',body(line(await stock(a),3)));
    await owners[0]!.query("UPDATE p12.sessions SET expires_at=clock_timestamp()-interval '1 second'");
    expect((await read(a,'session')).statusCode).toBe(401);
    expect((await write(a,'demo/reset')).statusCode).toBe(401);
    await second.close();
    second=await buildVisitors(config,other);
    expect((await pools[0]!.query('SELECT FROM p12.sessions')).rowCount).toBe(0);
    const next=await enter();
    expect(await stock(next)).toMatchObject(initial);
    expect(await reservations(next)).toEqual([]);
    expect((await read(b,'session')).statusCode).toBe(200);
    await checkBooks();
  });
  it('valida cada nueva conexión alojada antes de prestar su cliente',async()=>{
    if(config.hosted) {
      const {rows:[result]}=await pools[0]!.query("SELECT current_setting('neon.endpoint_id') AS endpoint");
      expect(result.endpoint).toBe(config.hosted.endpoint);
      return;
    }
    const managed=visitorConfig('trial',{VISITOR_PLATFORM:'hosted',VISITOR_MODE:'trial',
      VISITOR_NEON_HOST:'ep-inventory-example.eu-central-1.aws.neon.tech',VISITOR_INSTALLATION:config.installation,
      VISITOR_PASSWORD:'x'.repeat(36)+'Aa7!',VISITOR_ORIGIN:'https://demo.example.invalid',VISITOR_TTL_SECONDS:'1800'});
    // El servidor independiente local comparte nombres y marcadores, pero carece del endpoint administrado.
    const guarded=visitorPools({...managed,postgres:config.postgres,password:config.password});
    try {
      await expect(guarded[0]!.query('SELECT current_user')).rejects.toThrow('Destino');
      expect(guarded[0]!.totalCount).toBe(0);
    } finally {await Promise.all(guarded.map(pool=>pool.end()));}
  });
  it('arranca sin consultar datos y recupera una reserva tras un fallo de disponibilidad',async()=>{
    const probe=vi.spyOn(other[0]!,'query');
    let lazy:Server|undefined;
    try {
      lazy=await buildVisitors({...config,lazy:true},other);
      expect((await lazy.inject('/api/health')).statusCode).toBe(200);
      expect(probe).not.toHaveBeenCalled();
      const a=await session(await start(lazy),lazy),b=await session(await start(lazy),lazy);
      const product=(await catalog(a))[0]!,key=randomUUID(),order=body(line(product,3));
      const created=await write(a,'reservations',order,key,lazy);
      expect(created.statusCode).toBe(201);
      probe.mockRejectedValueOnce(Object.assign(new Error('Servicio suspendido'),{code:'57P03'}));
      const interrupted=await write(a,'reservations',order,key,lazy);
      expect(interrupted.statusCode).toBe(503);
      expect(interrupted.json().error.code).toBe('DATABASE_UNAVAILABLE');
      const retained=await write(a,'reservations',order,key,lazy);
      expect(retained.headers['idempotency-replayed']).toBe('true');
      expect(retained.json().id).toBe(created.json().id);
      expect(await stock(a)).toMatchObject(held);
      expect(await stock(b)).toMatchObject(initial);
      expect((await lazy.inject('/api/ready')).statusCode).toBe(200);
      await owners[0]!.query("UPDATE p12.sessions SET expires_at=clock_timestamp()-interval '1 second'");
      expect((await read(a,'session',lazy)).statusCode).toBe(401);
      expect((await pools[0]!.query('SELECT FROM p12.sessions')).rowCount).toBe(1);
      const response=await start(lazy);
      expect(response.statusCode).toBe(200);
      const next=await session(response,lazy);
      expect(next.id).not.toBe(a.id);
      expect(await stock(next)).toMatchObject(initial);
      expect(await reservations(next)).toEqual([]);
      expect((await read(b,'session',lazy)).statusCode).toBe(200);
      await checkBooks();
    } finally {probe.mockRestore();await lazy?.close();}
  });
});
