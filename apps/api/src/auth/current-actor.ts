import type { PoolClient } from 'pg';
import type { Role } from './session.js';
import { AppError } from '../errors.js';
export async function requireCurrentActor(client:Pick<PoolClient,'query'>,id:string,roles:Role[],sessionHash?:string,lock=false) {
  const result=await client.query('SELECT id,role,active FROM p12.users WHERE id=$1'+(lock?' FOR SHARE':''),[id]);
  const user=result.rows[0] as {id:string;role:Role;active:boolean}|undefined;
  if(!user?.active)throw new AppError(401,'SESSION_REQUIRED','La sesión ya no es válida o el usuario está inactivo.');
  // Una sentencia posterior al bloqueo ve también las sesiones revocadas durante la espera.
  if(sessionHash&&!(await client.query('SELECT 1 FROM p12.sessions WHERE user_id=$1 AND token_hash=$2 AND expires_at>clock_timestamp()',[id,sessionHash])).rowCount)
    throw new AppError(401,'SESSION_REQUIRED','La sesión ha sido revocada o ha caducado.');
  if(!roles.includes(user.role))throw new AppError(403,'FORBIDDEN','Tu rol vigente no permite esta operación.');
  return user;
}
