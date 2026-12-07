import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { AppError } from './errors.js';
export async function claimOperation<T>(client:PoolClient,actorId:string,key:string,fingerprint:string):Promise<
  {replayed:false;operationId:string}|{replayed:true;operationId:string;body:T}> {
  const operationId=randomUUID();
  const claim=await client.query('INSERT INTO p12.operations(id,actor_id,key,fingerprint) VALUES($1,$2,$3,$4) ON CONFLICT(actor_id,key) DO NOTHING RETURNING id',
    [operationId,actorId,key,fingerprint]);
  if(claim.rowCount!==0)return {replayed:false,operationId};
  const stored=(await client.query('SELECT id,fingerprint,response FROM p12.operations WHERE actor_id=$1 AND key=$2',[actorId,key])).rows[0];
  if(stored.fingerprint!==fingerprint)throw new AppError(409,'IDEMPOTENCY_CONFLICT','Esta clave ya corresponde a otra solicitud completada.');
  return {replayed:true,operationId:stored.id,body:stored.response as T};
}
export async function completeOperation(client:PoolClient,operationId:string,body:unknown) {
  await client.query('UPDATE p12.operations SET response=$2 WHERE id=$1',[operationId,JSON.stringify(body)]);
}
export function idempotencyKey(value:unknown):string {
  if(typeof value!=='string'||!/^[A-Za-z0-9._:-]{1,128}$/.test(value))
    throw new AppError(400,'IDEMPOTENCY_KEY_REQUIRED','Incluye una clave de operación válida.');
  return value;
}
