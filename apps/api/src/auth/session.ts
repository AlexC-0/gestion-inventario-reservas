import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { FastifyRequest } from 'fastify';
import type { Database } from '../db.js';
import { AppError } from '../errors.js';
export type Role='OPERATIONS'|'SALES'|'ADMIN';
export interface Actor { id: string; username: string; displayName: string; role: Role; tokenHash: string; csrfHash: string; }
declare module 'fastify' { interface FastifyRequest { actor: Actor | null; } }
export const token=()=>randomBytes(32).toString('base64url');
export const digest=(value:string)=>createHash('sha256').update(value).digest('hex');
export type Authorized = <T>(request:FastifyRequest,work:(db:Database,actor:Actor)=>Promise<T>)=>Promise<T>;
export async function authenticate(pool:Database, request:FastifyRequest, cookie='p12_session'):Promise<Actor> {
  const raw=request.cookies[cookie];
  if(!raw || !/^[A-Za-z0-9_-]{43}$/.test(raw)) throw new AppError(401,'SESSION_REQUIRED','Inicia sesión para continuar.');
  const result=await pool.query(
    'SELECT u.id,u.username,u.display_name AS "displayName",u.role,s.token_hash AS "tokenHash",s.csrf_hash AS "csrfHash" FROM p12.sessions s JOIN p12.users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>clock_timestamp() AND u.active',
    [digest(raw)]);
  const actor=result.rows[0] as Actor | undefined;
  if(!actor) throw new AppError(401,'SESSION_REQUIRED','La sesión ha caducado o ya no es válida.');
  request.actor=actor;
  return actor;
}
export function checkCsrf(request: FastifyRequest, actor: Actor) {
  const csrf=request.headers['x-csrf-token'];
  if(typeof csrf!=='string' || csrf.length>128 || !timingSafeEqual(Buffer.from(digest(csrf),'hex'),Buffer.from(actor.csrfHash,'hex')))
    throw new AppError(403,'CSRF_REJECTED','La protección de sesión no es válida. Recarga la sesión.');
}
export function requireOperations(actor: Actor) {
  if(!['OPERATIONS','ADMIN'].includes(actor.role)) throw new AppError(403,'FORBIDDEN','Tu rol solo permite consultar el inventario.');
}
export function publicActor(actor: Actor) {
  return {id:actor.id,username:actor.username,displayName:actor.displayName,role:actor.role};
}
