import { requireCurrentActor } from '../auth/current-actor.js';
import { claimOperation,completeOperation } from '../operations.js';
import { randomUUID } from 'node:crypto';
import type { Pool,PoolClient } from 'pg';
import { transaction, type Database } from '../db.js';
import { AppError } from '../errors.js';
import { movementFingerprint, nextPhysical, normalizeSku, type MovementInput } from './rules.js';
export interface Product {
  id:string; sku:string; name:string; active:boolean; physical:number; reserved:number; available:number;
}
export const productSelect='SELECT p.id,p.sku,p.name,p.active,s.physical::int,s.reserved::int,(s.physical-s.reserved)::int AS available FROM p12.products p JOIN p12.stock s ON s.product_id=p.id';
export async function getProduct(pool:Database,id:string):Promise<Product> {
  const {rows}=await pool.query(productSelect+' WHERE p.id=$1',[id]);
  if(!rows[0]) throw new AppError(404,'PRODUCT_NOT_FOUND','El producto no existe.');
  return rows[0] as Product;
}
export async function createProduct(pool:Pool,actorId:string,input:{sku:string;name:string;reason:string},sessionHash?:string):Promise<Product> {
  const sku=normalizeSku(input.sku),id=randomUUID();
  await transaction(pool,async client=>{
    await requireCurrentActor(client,actorId,['OPERATIONS','ADMIN'],sessionHash,true);
    await insertProduct(client,actorId,id,sku,input);
  });
  return getProduct(pool,id);
}
async function insertProduct(client:PoolClient,actorId:string,id:string,sku:string,input:{name:string;reason:string}) {
  await client.query('INSERT INTO p12.products(id,sku,name) VALUES($1,$2,$3)',[id,sku,input.name]);
  await client.query('INSERT INTO p12.stock(product_id) VALUES($1)',[id]);
  await client.query('INSERT INTO p12.catalog_audit(id,product_id,actor_id,after_data,reason) VALUES($1,$2,$3,$4,$5)',
    [randomUUID(),id,actorId,JSON.stringify({sku,name:input.name,active:true}),input.reason]);
}
export async function createProductWithInitialMovement(pool:Database,actorId:string,input:{sku:string;name:string;reason:string},key:string,movement:MovementInput) {
  const sku=normalizeSku(input.sku),id=randomUUID();
  return transaction(pool,client=>recordMovementOnClient(client,actorId,id,key,movement,undefined,async()=>{
    await requireCurrentActor(client,actorId,['OPERATIONS','ADMIN'],undefined,true);
    await insertProduct(client,actorId,id,sku,input);
  }));
}
export async function editProduct(pool:Pool,actorId:string,id:string,input:{name:string;active:boolean;reason:string},sessionHash?:string):Promise<Product> {
  await transaction(pool,async client=>{
    const locked=await client.query('SELECT physical,reserved FROM p12.stock WHERE product_id=$1 FOR UPDATE',[id]);
    if(!locked.rows[0]) throw new AppError(404,'PRODUCT_NOT_FOUND','El producto no existe.');
    await requireCurrentActor(client,actorId,['OPERATIONS','ADMIN'],sessionHash,true);
    const {physical,reserved}=locked.rows[0] as {physical:string;reserved:string};
    const old=(await client.query('SELECT sku,name,active FROM p12.products WHERE id=$1',[id])).rows[0];
    if(!input.active && (Number(physical)!==0||Number(reserved)!==0))
      throw new AppError(409,'PRODUCT_HAS_STOCK','Para desactivar, el producto debe quedar sin existencias ni reservas.');
    await client.query('UPDATE p12.products SET name=$2,active=$3,updated_at=clock_timestamp() WHERE id=$1',[id,input.name,input.active]);
    await client.query('INSERT INTO p12.catalog_audit(id,product_id,actor_id,before_data,after_data,reason) VALUES($1,$2,$3,$4,$5,$6)',
      [randomUUID(),id,actorId,JSON.stringify(old),JSON.stringify({sku:old.sku,name:input.name,active:input.active}),input.reason]);
  });
  return getProduct(pool,id);
}
export async function recordMovement(pool:Pool,actorId:string,productId:string,key:string,input:MovementInput,sessionHash?:string) {
  return transaction(pool,client=>recordMovementOnClient(client,actorId,productId,key,input,sessionHash));
}
async function recordMovementOnClient(client:PoolClient,actorId:string,productId:string,key:string,input:MovementInput,sessionHash?:string,initializeProduct?:()=>Promise<void>) {
  const fingerprint=movementFingerprint(productId,input);
  await requireCurrentActor(client,actorId,['OPERATIONS','ADMIN'],sessionHash);
  const claim=await claimOperation<MovementResult>(client,actorId,key,fingerprint);
  if(claim.replayed){await requireCurrentActor(client,actorId,['OPERATIONS','ADMIN'],sessionHash,true);return {body:claim.body,replayed:true};}
  const operationId=claim.operationId;
  if(initializeProduct)await initializeProduct();
  // El bloqueo precede a la lectura de estado y a la decisión de disponibilidad.
  const locked=await client.query('SELECT physical::int,reserved::int FROM p12.stock WHERE product_id=$1 FOR UPDATE',[productId]);
  if(!locked.rows[0]) throw new AppError(404,'PRODUCT_NOT_FOUND','El producto no existe.');
  await requireCurrentActor(client,actorId,['OPERATIONS','ADMIN'],sessionHash,true);
  const product=(await client.query('SELECT active FROM p12.products WHERE id=$1',[productId])).rows[0];
  if(!product.active) throw new AppError(409,'PRODUCT_INACTIVE','El producto está inactivo.');
  const {physical,reserved}=locked.rows[0] as {physical:number;reserved:number};
  const next=nextPhysical(physical,reserved,input.type,input.quantity);
  await client.query('UPDATE p12.stock SET physical=$2 WHERE product_id=$1',[productId,next]);
  const movementId=randomUUID();
  const inserted=await client.query('INSERT INTO p12.movements(id,product_id,actor_id,operation_id,type,quantity,delta,reason) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING created_at',
    [movementId,productId,actorId,operationId,input.type,input.quantity,input.type==='IN'?input.quantity:-input.quantity,input.reason]);
  const body:MovementResult={id:movementId,operationId,productId,type:input.type,quantity:input.quantity,
    reason:input.reason,physical:next,reserved,available:next-reserved,createdAt:inserted.rows[0].created_at.toISOString()};
  await completeOperation(client,operationId,body);
  return {body,replayed:false};
}
export interface MovementResult {
  id:string; operationId:string; productId:string; type:'IN'|'OUT'; quantity:number; reason:string;
  physical:number; reserved:number; available:number; createdAt:string;
}
