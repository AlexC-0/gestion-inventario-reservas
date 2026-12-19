import type { FastifyInstance } from 'fastify';
import type { Authorized } from '../auth/session.js';
import { AppError } from '../errors.js';
import { idempotencyKey } from '../operations.js';
import { createReservation,cancelReservation,confirmReservation,reservationDetail,listReservations } from './service.js';
import type { ReservationInput } from './rules.js';
const reason={type:'string',minLength:1,maxLength:500,pattern:'\\S'};
const params={type:'object',additionalProperties:false,required:['id'],properties:{id:{type:'string',format:'uuid'}}};
export function reservationRoutes(app:FastifyInstance,access:Authorized, visitors=false) {
  app.post<{Body:ReservationInput}>('/api/reservations',{schema:{body:{type:'object',additionalProperties:false,required:['reason','lines'],properties:{reason,lines:{
    type:'array',minItems:1,maxItems:50,items:{type:'object',additionalProperties:false,required:['productId','quantity'],properties:{productId:{type:'string',format:'uuid'},quantity:{type:'integer',minimum:1,maximum:1000000}}}
  }}}}},async(request,reply)=>{
    const result=await access(request,async (pool,actor)=>{
      if(actor.role==='OPERATIONS')throw new AppError(403,'RESERVATION_FORBIDDEN','Operaciones solo puede consultar reservas.');
      return createReservation(pool,actor.id,idempotencyKey(request.headers['idempotency-key']),request.body,actor.tokenHash);
    });
    return reply.code(201).header('Idempotency-Replayed',String(result.replayed)).send(result.body);
  });
  app.post<{Params:{id:string};Body:{reason:string}}>('/api/reservations/:id/cancel',{schema:{params,body:{
    type:'object',additionalProperties:false,required:['reason'],properties:{reason}}}},async(request,reply)=>{
    const result=await access(request,async (pool,actor)=>{
      if(actor.role==='OPERATIONS')throw new AppError(403,'RESERVATION_FORBIDDEN','Operaciones solo puede consultar reservas.');
      return cancelReservation(pool,actor.id,request.params.id,idempotencyKey(request.headers['idempotency-key']),request.body.reason,actor.tokenHash);
    });
    return reply.header('Idempotency-Replayed',String(result.replayed)).send(result.body);
  });
  app.post<{Params:{id:string};Body:{reason:string}}>('/api/reservations/:id/confirm',{schema:{params,body:{
    type:'object',additionalProperties:false,required:['reason'],properties:{reason}}}},async(request,reply)=>{
    const result=await access(request,async (pool,actor)=>{
      if(actor.role==='OPERATIONS')throw new AppError(403,'RESERVATION_FORBIDDEN','Operaciones solo puede consultar reservas.');
      return confirmReservation(pool,actor.id,request.params.id,idempotencyKey(request.headers['idempotency-key']),request.body.reason,actor.tokenHash);
    });
    return reply.header('Idempotency-Replayed',String(result.replayed)).send(result.body);
  });
  app.get<{Params:{id:string}}>('/api/reservations/:id',{schema:{params}},request=>access(request,pool=>reservationDetail(pool,request.params.id)));
  app.get<{Querystring:{status?:string;scope?:string;page?:string;limit?:string}}>('/api/reservations',{schema:{querystring:{
    type:'object',additionalProperties:false,properties:{status:{type:'string',enum:['ACTIVE','CANCELLED','CONFIRMED']},scope:{type:'string',enum:visitors?['mine']:['mine','team']},
      page:{type:'string',pattern:'^[1-9][0-9]{0,5}$'},limit:{type:'string',enum:['10','20','50']}}}}},request=>access(request,(pool,actor)=>
    listReservations(pool,actor.id,visitors?{...request.query,scope:'mine'}:request.query)));
}
