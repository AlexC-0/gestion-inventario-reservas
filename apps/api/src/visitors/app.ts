import type { FastifyRequest } from 'fastify';
import type { Pool, PoolClient } from 'pg';
import { httpServer, serveWeb } from '../app.js';
import { authenticate, checkCsrf, digest, publicActor, token, type Authorized } from '../auth/session.js';
import { transaction } from '../db.js';
import { AppError } from '../errors.js';
import { inventoryReadRoutes } from '../inventory/routes.js';
import { reservationRoutes } from '../reservations/routes.js';
import type { VisitorConfig } from './config.js';
import { verifyVisitorDatabase } from './identity.js';

const expired=()=>new AppError(401,'SESSION_REQUIRED','La visita ha finalizado. Inicia otra demostración.');
const limited={rateLimit:{max:10,timeWindow:'1 minute'}};
const empty={type:'object',additionalProperties:false,properties:{}};

async function locate(pools:Pool[], request:FastifyRequest, cookie:string) {
  const raw=request.cookies[cookie];
  if(!raw || !/^[A-Za-z0-9_-]{43}$/.test(raw)) return;
  for(const pool of pools) {
    const found=await pool.query('SELECT FROM p12.sessions WHERE token_hash=$1 AND expires_at>clock_timestamp()',[digest(raw)]);
    if(found.rowCount) return pool;
  }
}

async function cycle(client:PoolClient, action:'start'|'reset'|'end'|'expire', ttl:number, previous?:string, raw?:string) {
  const {rows:[result]}=await client.query('SELECT visitor.cycle($1,$2,$3,$4,$5) AS changed',
    [action,previous??null,raw?digest(raw):null,raw?digest(digest('csrf:'+raw)):null,ttl]);
  return result.changed as boolean;
}

export async function buildVisitors(config:VisitorConfig,pools:Pool[]) {
  const {cookie}=config;
  if(pools.length!==config.databases.length) throw new Error('Capacidad de visitantes no válida.');
  const verify=()=>Promise.all(pools.map((pool,index)=>verifyVisitorDatabase(pool,config,config.databases[index]!)));
  if(!config.lazy) await verify();
  const app=await httpServer([config.origin],true);
  const cookieOptions={httpOnly:true,sameSite:'strict' as const,secure:config.secure,path:'/'};
  const collect=()=>Promise.all(pools.map(pool=>transaction(pool,client=>cycle(client,'expire',config.ttl))));
  if(!config.lazy) {
    await collect();
    const timer=setInterval(()=>void collect().catch(()=>console.error('No se pudo liberar una visita caducada.')),30000);
    timer.unref();
    app.addHook('onClose',async()=>{clearInterval(timer);});
  }

  // La búsqueda solo propone una conexión. Tras el bloqueo se vuelve a validar la sesión
  // y el cliente conserva el bloqueo hasta confirmar o revertir la operación completa.
  async function visit<T>(request:FastifyRequest,exclusive:boolean,work:(client:PoolClient)=>Promise<T>) {
    const pool=await locate(pools,request,cookie);
    if(!pool) throw expired();
    return transaction(pool,async client=>{
      await client.query(exclusive?'SELECT pg_advisory_xact_lock(64310,1)':'SELECT pg_advisory_xact_lock_shared(64310,1)');
      const actor=await authenticate(client,request,cookie);
      const expected=request.headers['x-visitor-id'];
      if(actor.role!=='SALES' || actor.username!=='visitante' || (expected!==undefined && expected!==actor.id))
        throw expired();
      if(request.method==='POST') checkCsrf(request,actor);
      return work(client);
    });
  }
  const access:Authorized=(request,work)=>visit(request,false,client=>work(client,request.actor!));
  app.get('/api/health',{config:config.lazy?{rateLimit:false}:{}},async()=>{
    if(!config.lazy) await verify();
    return {status:'ok',project:'Inventario y reservas',mode:'demo',duration:config.ttl};
  });
  if(config.lazy) app.get('/api/ready',async()=>{
    await verify();
    return {status:'ok'};
  });
  app.post('/api/demo/start',{config:limited,schema:{body:empty,querystring:empty}},async(request,reply)=>{
    if(await locate(pools,request,cookie)) return {ok:true};
    const raw=token();
    for(const pool of pools) {
      if(await transaction(pool,client=>cycle(client,'start',config.ttl,undefined,raw))) {
        reply.setCookie(cookie,raw,{...cookieOptions,maxAge:config.ttl});
        return {ok:true};
      }
    }
    reply.header('Retry-After','30');
    throw new AppError(503,'DEMO_FULL','Todas las plazas están ocupadas. Vuelve a intentarlo en unos minutos.');
  });
  app.get('/api/session',request=>visit(request,false,async client=>{
    const actor=request.actor!;
    const {rows:[session]}=await client.query(`SELECT expires_at AS "expiresAt",
      ceil(extract(epoch FROM expires_at-clock_timestamp()))::int AS remaining
      FROM p12.sessions WHERE token_hash=$1`,[actor.tokenHash]);
    if(!session || session.remaining<=0) throw expired();
    return {user:publicActor(actor),csrfToken:digest('csrf:'+request.cookies[cookie]!),visit:session};
  }));
  app.post('/api/demo/reset',{config:limited,schema:{body:empty,querystring:empty}},async(request,reply)=>{
    const raw=token();
    const reset=await visit(request,true,client=>cycle(client,'reset',config.ttl,request.actor!.tokenHash,raw));
    if(!reset) throw expired();
    reply.setCookie(cookie,raw,{...cookieOptions,maxAge:config.ttl});
    return {ok:true};
  });
  app.post('/api/logout',async(request,reply)=>{
    if(!await visit(request,true,client=>cycle(client,'end',config.ttl,request.actor!.tokenHash))) throw expired();
    reply.clearCookie(cookie,cookieOptions);
    return {ok:true};
  });
  inventoryReadRoutes(app,access);
  reservationRoutes(app,access,true);
  return serveWeb(app);
}
