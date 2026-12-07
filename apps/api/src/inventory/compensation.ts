import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { transaction } from '../db.js';
import { AppError } from '../errors.js';
import { claimOperation,completeOperation } from '../operations.js';
import { requireCurrentActor } from '../auth/current-actor.js';
import { reservationFingerprint } from '../reservations/rules.js';
import { nextPhysical } from './rules.js';
export async function compensateMovement(pool:Pool,actorId:string,id:string,key:string,reason:string,sessionHash?:string) {
  id=id.toLowerCase();
  const fingerprint=reservationFingerprint('/api/movements/'+id+'/compensate',{reason});
  return transaction(pool,async client=>{
    await requireCurrentActor(client,actorId,['OPERATIONS','ADMIN'],sessionHash);
    const claim=await claimOperation<Record<string,unknown>>(client,actorId,key,fingerprint);
    if(claim.replayed){
      await requireCurrentActor(client,actorId,['OPERATIONS','ADMIN'],sessionHash,true);
      return {body:claim.body,replayed:true};
    }
    const original=(await client.query('SELECT id,product_id,quantity,delta,type,origin FROM p12.movements WHERE id=$1',[id])).rows[0];
    if(!original)throw new AppError(404,'MOVEMENT_NOT_FOUND','El movimiento no existe.');
    const stock=(await client.query('SELECT physical::int,reserved::int FROM p12.stock WHERE product_id=$1 FOR UPDATE',[original.product_id])).rows[0];
    await requireCurrentActor(client,actorId,['OPERATIONS','ADMIN'],sessionHash,true);
    if(original.origin==='COMPENSATION')throw new AppError(409,'CANNOT_COMPENSATE_COMPENSATION','No se puede compensar otra compensación.');
    if((await client.query('SELECT id FROM p12.movements WHERE original_movement_id=$1',[id])).rowCount)
      throw new AppError(409,'COMPENSATION_EXISTS','El movimiento ya tiene una compensación.');
    const product=(await client.query('SELECT active FROM p12.products WHERE id=$1',[original.product_id])).rows[0];
    if(!product.active)throw new AppError(409,'PRODUCT_INACTIVE','Reactiva el producto antes de compensar el movimiento.');
    const type=original.delta>0?'OUT':'IN';
    const physical=nextPhysical(stock.physical,stock.reserved,type,original.quantity);
    await client.query('UPDATE p12.stock SET physical=$2 WHERE product_id=$1',[original.product_id,physical]);
    const movementId=randomUUID();
    const inserted=await client.query("INSERT INTO p12.movements(id,product_id,actor_id,operation_id,type,quantity,delta,reason,origin,original_movement_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,'COMPENSATION',$9) RETURNING created_at",
      [movementId,original.product_id,actorId,claim.operationId,type,original.quantity,-original.delta,reason,id]);
    const body={id:movementId,operationId:claim.operationId,productId:original.product_id,type,quantity:original.quantity,delta:-original.delta,
      reason,origin:'COMPENSATION',originalMovementId:id,physical,reserved:stock.reserved,available:physical-stock.reserved,createdAt:inserted.rows[0].created_at.toISOString()};
    await completeOperation(client,claim.operationId,body);
    return {body,replayed:false};
  });
}
