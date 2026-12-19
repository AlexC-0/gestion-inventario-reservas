import { reconciliationRoutes } from './reconciliation.js';
import { accessRoutes } from './access/routes.js';
import { reservationRoutes } from './reservations/routes.js';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Pool } from 'pg';
import type { Config } from './config.js';
import { authenticate, checkCsrf, digest, publicActor, token } from './auth/session.js';
import { hashPassword, verifyPassword } from './auth/password.js';
import type { Authorized } from './auth/session.js';
import { inventoryReadRoutes,inventoryRoutes } from './inventory/routes.js';
import { AppError, databaseUnavailable, pgCode } from './errors.js';
export async function httpServer(origins:string[],visitors=false) {
  const app=Fastify({logger:false,bodyLimit:16384,ajv:{customOptions:{coerceTypes:false,removeAdditional:false}}});
  app.decorateRequest('actor',null);
  await app.register(cookie);
  await app.register(rateLimit,visitors?{global:true,max:180,timeWindow:'1 minute'}:{global:false});
  app.addHook('onRequest',async(request,reply)=>{
    reply.header('X-Content-Type-Options','nosniff').header('X-Frame-Options','DENY')
      .header('Referrer-Policy','same-origin')
      .header('Content-Security-Policy',"default-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'");
    if(!visitors && !request.url.startsWith('/api/')) return;
    reply.header('Cache-Control','no-store');
    if(!['GET','HEAD','OPTIONS'].includes(request.method)) {
      const origin=request.headers.origin;
      if(typeof origin!=='string' || !origins.includes(origin))
        throw new AppError(403,'ORIGIN_REJECTED','El origen de la solicitud no está permitido.');
    }
  });
  app.setErrorHandler((error,request,reply)=>{
    const code=pgCode(error); const httpError=error as {validation?:unknown;statusCode?:number};
    let status=500,errorCode='INTERNAL_ERROR',message='No se pudo completar la operación. Conserva la clave y vuelve a intentarlo.';
    if(error instanceof AppError) { status=error.status; errorCode=error.code; message=error.message; }
    else if(httpError.validation || httpError.statusCode===400) {status=400;errorCode='VALIDATION_ERROR';message='Revisa los campos y sus límites.';}
    else if(httpError.statusCode===429) {status=429;errorCode=visitors?'RATE_LIMIT':'LOGIN_RATE_LIMIT';message=visitors?'Demasiadas solicitudes. Espera un momento y vuelve a intentarlo.':'Demasiados intentos. Espera antes de volver a acceder.';}
    else if(code==='23505') {status=409;const constraint=(error as {constraint?:string}).constraint;errorCode=constraint==='products_sku_key'?'SKU_CONFLICT':constraint==='users_username_key'?'USERNAME_CONFLICT':constraint==='movement_one_compensation'?'COMPENSATION_EXISTS':'RESOURCE_CONFLICT';message=constraint==='products_sku_key'?'El SKU ya está registrado y no se puede reutilizar.':constraint==='users_username_key'?'El nombre de acceso ya está registrado.':constraint==='movement_one_compensation'?'El movimiento ya tiene una compensación.':'La operación entra en conflicto con un registro existente.';}
    else if(code==='55P03'||code==='40P01'||code==='40001'||code==='57014') {status=503;errorCode='RETRYABLE';message='La operación está ocupada. Reintenta con la misma clave.';}
    else if(['ECONNREFUSED','ETIMEDOUT','57P01','53300','08006'].includes(code??'') || (visitors && databaseUnavailable(error))) {status=503;errorCode='DATABASE_UNAVAILABLE';message='La base de datos no está disponible.';}
    reply.code(status).send({error:{code:errorCode,message,requestId:request.id}});
  });
  return app;
}

export async function serveWeb(app:Awaited<ReturnType<typeof httpServer>>) {
  const staticRoot=fileURLToPath(new URL('../../web/dist/',import.meta.url));
  if(existsSync(staticRoot)) await app.register(fastifyStatic,{root:staticRoot,index:'index.html'});
  app.setNotFoundHandler((request,reply)=>reply.code(404).send({error:{code:'NOT_FOUND',message:'El recurso no existe.',requestId:request.id}}));
  return app;
}

export async function buildApp(config:Config,pool:Pool) {
  const app=await httpServer(config.origins);
  const dummyHash=await hashPassword(token());
  app.addHook('onRequest',async(request)=>{
    if(!request.url.startsWith('/api/')) return;
    const pathname=request.url.split('?')[0];
    if(pathname==='/api/health' || pathname==='/api/login') return;
    const actor=await authenticate(pool,request);
    if(!['GET','HEAD','OPTIONS'].includes(request.method)) checkCsrf(request,actor);
  });
  app.get('/api/health',async()=>{
    await pool.query('SELECT 1');
    return {status:'ok',project:'Inventario y reservas'};
  });
  app.post<{Body:{username:string;password:string}}>('/api/login',{
    config:{rateLimit:{max:10,timeWindow:'15 minutes'}},
    schema:{body:{type:'object',additionalProperties:false,required:['username','password'],properties:{
      username:{type:'string',minLength:3,maxLength:80},password:{type:'string',minLength:1,maxLength:256}}}},
  },async(request,reply)=>{
    const username=request.body.username.trim().toLowerCase();
    const user=(await pool.query('SELECT id,password_hash,active FROM p12.users WHERE username=$1',[username])).rows[0];
    const valid=await verifyPassword(request.body.password,user?.password_hash??dummyHash);
    if(!user || !user.active || !valid) throw new AppError(401,'LOGIN_INVALID','Usuario o contraseña incorrectos.');
    const raw=token(), csrf=digest('csrf:'+raw);
    // Sustituye la sesión de este navegador sin conservar sesiones huérfanas de login.
    const client=await pool.connect();
    try {
      await client.query('BEGIN');
      const current=(await client.query('SELECT active,password_hash FROM p12.users WHERE id=$1 FOR SHARE',[user.id])).rows[0];
      if(!current?.active||current.password_hash!==user.password_hash)throw new AppError(401,'LOGIN_INVALID','Usuario o contraseña incorrectos.');
      const old=request.cookies.p12_session;
      if(old) await client.query('DELETE FROM p12.sessions WHERE token_hash=$1',[digest(old)]);
      await client.query('INSERT INTO p12.sessions(token_hash,user_id,csrf_hash,expires_at) VALUES($1,$2,$3,clock_timestamp()+$4*interval \'1 second\')',
        [digest(raw),user.id,digest(csrf),config.sessionTtlSeconds]);
      await client.query('COMMIT');
    } catch(error) {await client.query('ROLLBACK');throw error;} finally {client.release();}
    reply.setCookie('p12_session',raw,{httpOnly:true,sameSite:'strict',secure:config.secureCookie,path:'/',maxAge:config.sessionTtlSeconds});
    return {ok:true};
  });
  app.get('/api/session',async request=>({user:publicActor(request.actor!),csrfToken:digest('csrf:'+request.cookies.p12_session!)}));
  app.post('/api/logout',async(request,reply)=>{
    await pool.query('DELETE FROM p12.sessions WHERE token_hash=$1',[request.actor!.tokenHash]);
    reply.clearCookie('p12_session',{path:'/',httpOnly:true,sameSite:'strict',secure:config.secureCookie});
    return {ok:true};
  });
  const access:Authorized = (request,work)=>work(pool,request.actor!);
  inventoryReadRoutes(app,access);
  inventoryRoutes(app,pool);
  reservationRoutes(app,access);
  accessRoutes(app,pool);
  await reconciliationRoutes(app,pool);
  return serveWeb(app);
}
