import { randomUUID } from 'node:crypto';
import type { Pool,PoolClient } from 'pg';
import { transaction, type Database } from '../db.js';
import { AppError } from '../errors.js';
import { claimOperation,completeOperation } from '../operations.js';
import { requireCurrentActor } from '../auth/current-actor.js';
import { canonicalReservation,reservationFingerprint,type ReservationInput } from './rules.js';
import type { Role } from '../auth/session.js';
type QueryClient=Pick<Pool,'query'>|Pick<PoolClient,'query'>;
export interface ReservationHeader {
 id:string;createdBy:string;creator:string;createdAt:string;reason:string;status:'ACTIVE'|'CANCELLED'|'CONFIRMED';
 cancelledBy:string|null;cancelledAt:string|null;cancelReason:string|null;
 confirmedBy:string|null;confirmedAt:string|null;confirmReason:string|null;
}
export interface ReservationDetail extends ReservationHeader {
 lines:{id:string;productId:string;sku:string;name:string;quantity:number;physical:number;reserved:number;available:number}[];
 events:{id:string;type:string;actor:string;actorId:string;reason:string;createdAt:string;operationId:string}[];
 movements:{id:string;productId:string;reservationLineId:string;quantity:number;reason:string;createdAt:string;compensationId:string|null}[];
}
const headerSql=`SELECT r.id,r.created_by AS "createdBy",u.display_name AS creator,r.created_at AS "createdAt",r.reason,r.status,
 r.cancelled_by AS "cancelledBy",r.cancelled_at AS "cancelledAt",r.cancel_reason AS "cancelReason",
 r.confirmed_by AS "confirmedBy",r.confirmed_at AS "confirmedAt",r.confirm_reason AS "confirmReason"
 FROM p12.reservations r JOIN p12.users u ON u.id=r.created_by`;
function ownership(role:Role,actorId:string,createdBy:string) {
 if(role!=='ADMIN'&&actorId!==createdBy)throw new AppError(403,'RESERVATION_NOT_OWNED','Solo puedes operar sobre tus propias reservas.');
}
async function header(client:QueryClient,id:string):Promise<ReservationHeader> {
 const row=(await client.query(headerSql+' WHERE r.id=$1',[id])).rows[0] as ReservationHeader|undefined;
 if(!row)throw new AppError(404,'RESERVATION_NOT_FOUND','La reserva no existe.');
 return row;
}
export async function reservationDetail(client:QueryClient,id:string):Promise<ReservationDetail> {
 const result=await client.query(`
 SELECT r.id,r.created_by AS "createdBy",u.display_name AS creator,r.created_at AS "createdAt",r.reason,r.status,
 r.cancelled_by AS "cancelledBy",r.cancelled_at AS "cancelledAt",r.cancel_reason AS "cancelReason",
 r.confirmed_by AS "confirmedBy",r.confirmed_at AS "confirmedAt",r.confirm_reason AS "confirmReason",
 COALESCE((SELECT jsonb_agg(jsonb_build_object('id',l.id,'productId',l.product_id,'sku',p.sku,'name',p.name,'quantity',l.quantity,
 'physical',s.physical,'reserved',s.reserved,'available',s.physical-s.reserved) ORDER BY l.product_id)
 FROM p12.reservation_lines l JOIN p12.products p ON p.id=l.product_id JOIN p12.stock s ON s.product_id=l.product_id WHERE l.reservation_id=r.id),'[]'::jsonb) AS lines,
 COALESCE((SELECT jsonb_agg(jsonb_build_object('id',e.id,'type',e.type,'actor',a.display_name,'actorId',e.actor_id,'reason',e.reason,
 'createdAt',e.created_at,'operationId',e.operation_id) ORDER BY e.created_at,e.id)
 FROM p12.reservation_events e JOIN p12.users a ON a.id=e.actor_id WHERE e.reservation_id=r.id),'[]'::jsonb) AS events,
 COALESCE((SELECT jsonb_agg(jsonb_build_object('id',m.id,'productId',m.product_id,'reservationLineId',m.reservation_line_id,
 'quantity',m.quantity,'reason',m.reason,'createdAt',m.created_at,'compensationId',(SELECT c.id FROM p12.movements c WHERE c.original_movement_id=m.id)) ORDER BY m.reservation_line_id)
 FROM p12.movements m WHERE m.reservation_id=r.id AND m.origin='CONFIRMATION'),'[]'::jsonb) AS movements
 FROM p12.reservations r JOIN p12.users u ON u.id=r.created_by WHERE r.id=$1`,[id]);
 if(!result.rows[0])throw new AppError(404,'RESERVATION_NOT_FOUND','La reserva no existe.');
 return result.rows[0] as ReservationDetail;
}
async function lockStock(client:PoolClient,ids:string[]) {
 const {rows}=await client.query('SELECT product_id AS id,physical::int,reserved::int FROM p12.stock WHERE product_id=ANY($1::uuid[]) ORDER BY product_id FOR UPDATE',[ids]);
 if(rows.length!==ids.length)throw new AppError(404,'PRODUCT_NOT_FOUND','Algún producto no existe.');
 return new Map(rows.map(row=>[row.id as string,{physical:row.physical as number,reserved:row.reserved as number}]));
}
export async function createReservation(pool:Database,actorId:string,key:string,raw:ReservationInput,sessionHash?:string) {
 const input=canonicalReservation(raw),fingerprint=reservationFingerprint('/api/reservations',input);
 return transaction(pool,async client=>{
  await requireCurrentActor(client,actorId,['SALES','ADMIN'],sessionHash);
  const claim=await claimOperation<ReservationDetail>(client,actorId,key,fingerprint);
  if(claim.replayed){await requireCurrentActor(client,actorId,['SALES','ADMIN'],sessionHash,true);return {body:claim.body,replayed:true};}
  const stocks=await lockStock(client,input.lines.map(line=>line.productId));
  await requireCurrentActor(client,actorId,['SALES','ADMIN'],sessionHash,true);
  const active=(await client.query('SELECT id,active FROM p12.products WHERE id=ANY($1::uuid[])',[input.lines.map(line=>line.productId)])).rows;
  for(const line of input.lines){
   if(!active.find(product=>product.id===line.productId)?.active)throw new AppError(409,'PRODUCT_INACTIVE','Un producto de la reserva está inactivo.');
   const stock=stocks.get(line.productId)!;
   if(stock.physical-stock.reserved<line.quantity)throw new AppError(409,'INSUFFICIENT_STOCK','No hay disponibilidad suficiente para todos los productos.');
  }
  const id=randomUUID();
  await client.query('INSERT INTO p12.reservations(id,created_by,reason,creation_operation_id) VALUES($1,$2,$3,$4)',[id,actorId,input.reason,claim.operationId]);
  for(const line of input.lines){
   await client.query('UPDATE p12.stock SET reserved=reserved+$2 WHERE product_id=$1',[line.productId,line.quantity]);
   await client.query('INSERT INTO p12.reservation_lines(id,reservation_id,product_id,quantity) VALUES($1,$2,$3,$4)',[randomUUID(),id,line.productId,line.quantity]);
  }
  await client.query("INSERT INTO p12.reservation_events(id,reservation_id,actor_id,type,reason,operation_id) VALUES($1,$2,$3,'CREATED',$4,$5)",[randomUUID(),id,actorId,input.reason,claim.operationId]);
  const body=await reservationDetail(client,id);
  await completeOperation(client,claim.operationId,body);
  return {body,replayed:false};
 });
}
async function transitionReservation(pool:Database,actorId:string,id:string,key:string,reason:string,destination:'CANCELLED'|'CONFIRMED',sessionHash?:string) {
 id=id.toLowerCase();
 const action=destination==='CONFIRMED'?'confirm':'cancel';
 const fingerprint=reservationFingerprint('/api/reservations/'+id+'/'+action,{reason});
 return transaction(pool,async client=>{
  const initial=await header(client,id);
  ownership((await requireCurrentActor(client,actorId,['SALES','ADMIN'],sessionHash)).role,actorId,initial.createdBy);
  const claim=await claimOperation<ReservationDetail>(client,actorId,key,fingerprint);
  ownership((await requireCurrentActor(client,actorId,['SALES','ADMIN'],sessionHash,claim.replayed)).role,actorId,initial.createdBy);
  if(claim.replayed)return {body:claim.body,replayed:true};
  const lines=(await client.query('SELECT id,product_id AS "productId",quantity FROM p12.reservation_lines WHERE reservation_id=$1 ORDER BY product_id',[id])).rows as {id:string;productId:string;quantity:number}[];
  if(!lines.length)throw new AppError(409,'RESERVATION_INCOMPLETE','La reserva no tiene líneas válidas.');
  const stocks=await lockStock(client,lines.map(line=>line.productId));
  await client.query('SELECT id FROM p12.reservations WHERE id=$1 FOR UPDATE',[id]);
  const current=await header(client,id);
  ownership((await requireCurrentActor(client,actorId,['SALES','ADMIN'],sessionHash,true)).role,actorId,current.createdBy);
  if(current.status!=='ACTIVE'&&current.status!==destination)throw new AppError(409,'RESERVATION_STATE_CONFLICT','La reserva ya tiene un estado terminal incompatible.');
  if(current.status==='ACTIVE'){
   for(const line of lines){
    const stock=stocks.get(line.productId)!;
    if(stock.reserved<line.quantity)throw new AppError(409,'RESERVATION_BALANCE_CONFLICT','La retención no coincide con la reserva; requiere conciliación.');
    if(destination==='CONFIRMED'){
     await client.query('UPDATE p12.stock SET physical=physical-$2,reserved=reserved-$2 WHERE product_id=$1',[line.productId,line.quantity]);
     await client.query("INSERT INTO p12.movements(id,product_id,actor_id,operation_id,type,quantity,delta,reason,origin,reservation_id,reservation_line_id) VALUES($1,$2,$3,$4,'OUT',$5,-$5::integer,$6,'CONFIRMATION',$7,$8)",
      [randomUUID(),line.productId,actorId,claim.operationId,line.quantity,reason,id,line.id]);
    }else await client.query('UPDATE p12.stock SET reserved=reserved-$2 WHERE product_id=$1',[line.productId,line.quantity]);
   }
   if(destination==='CONFIRMED')await client.query("UPDATE p12.reservations SET status='CONFIRMED',confirmed_by=$2,confirmed_at=clock_timestamp(),confirm_reason=$3 WHERE id=$1",[id,actorId,reason]);
   else await client.query("UPDATE p12.reservations SET status='CANCELLED',cancelled_by=$2,cancelled_at=clock_timestamp(),cancel_reason=$3 WHERE id=$1",[id,actorId,reason]);
   await client.query('INSERT INTO p12.reservation_events(id,reservation_id,actor_id,type,reason,operation_id) VALUES($1,$2,$3,$4,$5,$6)',[randomUUID(),id,actorId,destination,reason,claim.operationId]);
  }
  const body=await reservationDetail(client,id);
  await completeOperation(client,claim.operationId,body);
  return {body,replayed:false};
 });
}
export async function cancelReservation(pool:Database,actorId:string,id:string,key:string,reason:string,sessionHash?:string) {
 return transitionReservation(pool,actorId,id,key,reason,'CANCELLED',sessionHash);
}
export async function confirmReservation(pool:Database,actorId:string,id:string,key:string,reason:string,sessionHash?:string) {
 return transitionReservation(pool,actorId,id,key,reason,'CONFIRMED',sessionHash);
}
export async function listReservations(pool:Database,actorId:string,query:{status?:string;scope?:string;page?:string;limit?:string}) {
 const page=Number(query.page??1),pageSize=Number(query.limit??20);
 const result=await pool.query(
  'SELECT r.id,r.created_by AS "createdBy",u.display_name AS creator,r.created_at AS "createdAt",r.reason,r.status,(SELECT count(*)::int FROM p12.reservation_lines l WHERE l.reservation_id=r.id) AS "lineCount" '+
  'FROM p12.reservations r JOIN p12.users u ON u.id=r.created_by WHERE ($1::text IS NULL OR r.status=$1) AND ($2::uuid IS NULL OR r.created_by=$2) ORDER BY r.created_at DESC,r.id DESC LIMIT $3 OFFSET $4',
  [query.status??null,query.scope==='mine'?actorId:null,pageSize+1,(page-1)*pageSize]);
 return {items:result.rows.slice(0,pageSize),page,pageSize,hasNext:result.rows.length>pageSize};
}
