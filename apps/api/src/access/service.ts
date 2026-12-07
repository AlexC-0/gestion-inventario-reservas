import { randomUUID } from 'node:crypto';
import type { Pool,PoolClient } from 'pg';
import { transaction } from '../db.js';
import { AppError } from '../errors.js';
import { hashPassword } from '../auth/password.js';
import { requireCurrentActor } from '../auth/current-actor.js';
import type { Role } from '../auth/session.js';
export interface UserProfile {displayName:string;role:Role;active:boolean;}
export interface PublicUser extends UserProfile {id:string;username:string;createdAt:string;}
export const publicUserSql='SELECT id,username,display_name AS "displayName",role,active,created_at AS "createdAt" FROM p12.users';
export const accessGuard=[12003,1] as const;
async function guard(client:PoolClient,actorId:string,sessionHash:string) {
  await client.query('SELECT pg_advisory_xact_lock($1::int,$2::int)',[...accessGuard]);
  await requireCurrentActor(client,actorId,['ADMIN'],sessionHash,true);
}
function profile(user:PublicUser) {return {displayName:user.displayName,role:user.role,active:user.active};}
async function audit(client:PoolClient,actorId:string,userId:string,action:string,before:unknown,after:unknown) {
  await client.query('INSERT INTO p12.access_audit(id,actor_id,user_id,action,before_data,after_data) VALUES($1,$2,$3,$4,$5,$6)',
    [randomUUID(),actorId,userId,action,before===null?null:JSON.stringify(before),after===null?null:JSON.stringify(after)]);
}
export async function createUser(pool:Pool,actorId:string,sessionHash:string,input:UserProfile&{username:string;password:string}) {
  const username=input.username.trim().toLowerCase();
  if(!/^[a-z0-9][a-z0-9._-]{2,79}$/.test(username))throw new AppError(400,'INVALID_USERNAME','Usa de 3 a 80 letras, números, puntos, guiones o guiones bajos.');
  const passwordHash=await hashPassword(input.password);
  return transaction(pool,async client=>{
    await guard(client,actorId,sessionHash);
    const id=randomUUID();
    await client.query('INSERT INTO p12.users(id,username,display_name,role,active,password_hash) VALUES($1,$2,$3,$4,$5,$6)',
      [id,username,input.displayName.trim(),input.role,input.active,passwordHash]);
    const user=(await client.query(publicUserSql+' WHERE id=$1',[id])).rows[0] as PublicUser;
    await audit(client,actorId,id,'CREATED',null,profile(user));
    return {user,sessionRevoked:false};
  });
}
export async function updateUser(pool:Pool,actorId:string,sessionHash:string,id:string,input:UserProfile) {
  return transaction(pool,async client=>{
    await guard(client,actorId,sessionHash);
    const user=(await client.query(publicUserSql+' WHERE id=$1 FOR NO KEY UPDATE',[id])).rows[0] as PublicUser|undefined;
    if(!user)throw new AppError(404,'USER_NOT_FOUND','El usuario no existe.');
    if(user.role==='ADMIN'&&user.active&&(input.role!=='ADMIN'||!input.active)){
      const admins=(await client.query("SELECT id FROM p12.users WHERE role='ADMIN' AND active ORDER BY id")).rows;
      if(admins.length<=1)throw new AppError(409,'LAST_ACTIVE_ADMIN','Debe conservarse al menos un administrador activo.');
    }
    const displayName=input.displayName.trim();
    const changed=user.displayName!==displayName||user.role!==input.role||user.active!==input.active;
    if(!changed)return {user,sessionRevoked:false};
    const revoke=user.role!==input.role||user.active!==input.active;
    await client.query('UPDATE p12.users SET display_name=$2,role=$3,active=$4 WHERE id=$1',[id,displayName,input.role,input.active]);
    if(revoke)await client.query('DELETE FROM p12.sessions WHERE user_id=$1',[id]);
    const after=(await client.query(publicUserSql+' WHERE id=$1',[id])).rows[0] as PublicUser;
    await audit(client,actorId,id,'UPDATED',profile(user),profile(after));
    return {user:after,sessionRevoked:revoke&&id===actorId};
  });
}
export async function resetPassword(pool:Pool,actorId:string,sessionHash:string,id:string,password:string) {
  const passwordHash=await hashPassword(password);
  return transaction(pool,async client=>{
    await guard(client,actorId,sessionHash);
    if(!(await client.query('SELECT id FROM p12.users WHERE id=$1 FOR NO KEY UPDATE',[id])).rowCount)throw new AppError(404,'USER_NOT_FOUND','El usuario no existe.');
    await client.query('UPDATE p12.users SET password_hash=$2 WHERE id=$1',[id,passwordHash]);
    await client.query('DELETE FROM p12.sessions WHERE user_id=$1',[id]);
    await audit(client,actorId,id,'PASSWORD_RESET',null,null);
    return {ok:true,sessionRevoked:id===actorId};
  });
}
