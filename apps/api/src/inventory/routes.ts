import { compensateMovement } from './compensation.js';
import { idempotencyKey } from '../operations.js';
import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { requireOperations, type Authorized } from '../auth/session.js';
import { AppError } from '../errors.js';
import { createProduct, editProduct, getProduct, productSelect, recordMovement } from './service.js';
import type { MovementInput } from './rules.js';
const text=(maxLength:number)=>({type:'string',minLength:1,maxLength,pattern:'\\S'});
const params={type:'object',required:['id'],additionalProperties:false,properties:{id:{type:'string',format:'uuid'}}};
export function inventoryRoutes(app:FastifyInstance,pool:Pool) {
  app.post<{Body:{sku:string;name:string;reason:string}}>('/api/products',{schema:{body:{type:'object',additionalProperties:false,required:['sku','name','reason'],
    properties:{sku:text(64),name:text(160),reason:text(500)}}}},async(request,reply)=>{
    requireOperations(request.actor!);
    const input={sku:request.body.sku,name:request.body.name.trim(),reason:request.body.reason.trim()};
    return reply.code(201).send(await createProduct(pool,request.actor!.id,input,request.actor!.tokenHash));
  });
  app.patch<{Params:{id:string};Body:{name:string;active:boolean;reason:string}}>('/api/products/:id',{schema:{params,body:{
    type:'object',additionalProperties:false,required:['name','active','reason'],properties:{name:text(160),active:{type:'boolean'},reason:text(500)}}}},async request=>{
    requireOperations(request.actor!);
    return editProduct(pool,request.actor!.id,request.params.id,{...request.body,name:request.body.name.trim(),reason:request.body.reason.trim()},request.actor!.tokenHash);
  });
  app.post<{Params:{id:string};Body:MovementInput}>('/api/products/:id/movements',{schema:{params,body:{
    type:'object',additionalProperties:false,required:['type','quantity','reason'],
    properties:{type:{type:'string',enum:['IN','OUT']},quantity:{type:'integer',minimum:1,maximum:1000000},reason:text(500)}}}},async(request,reply)=>{
    requireOperations(request.actor!);
    const key=request.headers['idempotency-key'];
    if(typeof key!=='string'|| !/^[A-Za-z0-9._:-]{1,128}$/.test(key))
      throw new AppError(400,'IDEMPOTENCY_KEY_REQUIRED','Incluye una clave de operación válida.');
    const result=await recordMovement(pool,request.actor!.id,request.params.id,key,request.body,request.actor!.tokenHash);
    return reply.code(201).header('Idempotency-Replayed',String(result.replayed)).send(result.body);
  });
  app.post<{Params:{id:string};Body:{reason:string}}>('/api/movements/:id/compensate',{schema:{params,body:{type:'object',additionalProperties:false,required:['reason'],properties:{reason:text(500)}}}},async(request,reply)=>{
    requireOperations(request.actor!);
    const result=await compensateMovement(pool,request.actor!.id,request.params.id,idempotencyKey(request.headers['idempotency-key']),request.body.reason,request.actor!.tokenHash);
    return reply.code(201).header('Idempotency-Replayed',String(result.replayed)).send(result.body);
  });
}

export function inventoryReadRoutes(app:FastifyInstance,access:Authorized) {
  app.get('/api/products',request=>access(request,async pool=>({
    products:(await pool.query(productSelect+' ORDER BY p.sku')).rows,
  })));
  app.get<{Params:{id:string}}>('/api/products/:id',{schema:{params}},
    request=>access(request,pool=>getProduct(pool,request.params.id)));
  app.get<{Params:{id:string};Querystring:{page?:string}}>('/api/products/:id/history',{schema:{params,querystring:{
    type:'object',additionalProperties:false,properties:{page:{type:'string',pattern:'^[1-9][0-9]{0,5}$'}}}}},request=>access(request,async pool=>{
    await getProduct(pool,request.params.id);
    const page=Number(request.query.page??1), pageSize=20;
    const {rows}=await pool.query('SELECT m.id,m.type,m.quantity,m.delta,m.reason,m.created_at AS "createdAt",u.display_name AS actor,m.operation_id AS "operationId",m.origin,m.reservation_id AS "reservationId",m.reservation_line_id AS "reservationLineId",m.original_movement_id AS "originalMovementId",(SELECT c.id FROM p12.movements c WHERE c.original_movement_id=m.id) AS "compensationId" FROM p12.movements m JOIN p12.users u ON u.id=m.actor_id WHERE m.product_id=$1 ORDER BY m.created_at DESC,m.id DESC LIMIT $2 OFFSET $3',
      [request.params.id,pageSize+1,(page-1)*pageSize]);
    return {items:rows.slice(0,pageSize),page,pageSize,hasNext:rows.length>pageSize};
  }));
}
