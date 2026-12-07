import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { AppError } from '../errors.js';
import { idempotencyKey } from '../operations.js';
import { createReservation,cancelReservation,confirmReservation,reservationDetail,listReservations } from './service.js';
import type { ReservationInput } from './rules.js';
const reason={type:'string',minLength:1,maxLength:500,pattern:'\\S'};
const params={type:'object',additionalProperties:false,required:['id'],properties:{id:{type:'string',format:'uuid'}}};
export function reservationRoutes(app:FastifyInstance,pool:Pool) {
  app.post<{Body:ReservationInput}>('/api/reservations',{schema:{body:{type:'object',additionalProperties:false,required:['reason','lines'],properties:{reason,lines:{
    type:'array',minItems:1,maxItems:50,items:{type:'object',additionalProperties:false,required:['productId','quantity'],properties:{productId:{type:'string',format:'uuid'},quantity:{type:'integer',minimum:1,maximum:1000000}}}
  }}}}},async(request,reply)=>{
    if(request.actor!.role==='OPERATIONS')throw new AppError(403,'RESERVATION_FORBIDDEN','Operaciones solo puede consultar reservas.');
    const result=await createReservation(pool,request.actor!.id,idempotencyKey(request.headers['idempotency-key']),request.body,request.actor!.tokenHash);
    return reply.code(201).header('Idempotency-Replayed',String(result.replayed)).send(result.body);
  });
  app.post<{Params:{id:string};Body:{reason:string}}>('/api/reservations/:id/cancel',{schema:{params,body:{
    type:'object',additionalProperties:false,required:['reason'],properties:{reason}}}},async(request,reply)=>{
    if(request.actor!.role==='OPERATIONS')throw new AppError(403,'RESERVATION_FORBIDDEN','Operaciones solo puede consultar reservas.');
    const result=await cancelReservation(pool,request.actor!.id,request.params.id,idempotencyKey(request.headers['idempotency-key']),request.body.reason,request.actor!.tokenHash);
    return reply.header('Idempotency-Replayed',String(result.replayed)).send(result.body);
  });
  app.post<{Params:{id:string};Body:{reason:string}}>('/api/reservations/:id/confirm',{schema:{params,body:{
    type:'object',additionalProperties:false,required:['reason'],properties:{reason}}}},async(request,reply)=>{
    if(request.actor!.role==='OPERATIONS')throw new AppError(403,'RESERVATION_FORBIDDEN','Operaciones solo puede consultar reservas.');
    const result=await confirmReservation(pool,request.actor!.id,request.params.id,idempotencyKey(request.headers['idempotency-key']),request.body.reason,request.actor!.tokenHash);
    return reply.header('Idempotency-Replayed',String(result.replayed)).send(result.body);
  });
  app.get<{Params:{id:string}}>('/api/reservations/:id',{schema:{params}},request=>reservationDetail(pool,request.params.id));
  app.get<{Querystring:{status?:string;scope?:string;page?:string;limit?:string}}>('/api/reservations',{schema:{querystring:{
    type:'object',additionalProperties:false,properties:{status:{type:'string',enum:['ACTIVE','CANCELLED','CONFIRMED']},scope:{type:'string',enum:['mine','team']},
      page:{type:'string',pattern:'^[1-9][0-9]{0,5}$'},limit:{type:'string',enum:['10','20','50']}}}}},request=>listReservations(pool,request.actor!.id,request.query));
}
