import { createHash } from 'node:crypto';
import { AppError } from '../errors.js';
export interface ReservationLineInput { productId:string;quantity:number; }
export interface ReservationInput { reason:string;lines:ReservationLineInput[]; }
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export function canonicalReservation(input:ReservationInput):ReservationInput {
  if(typeof input.reason!=='string'||!input.reason.trim()||input.reason.length>500
    ||!Array.isArray(input.lines)||input.lines.length<1||input.lines.length>50)
    throw new AppError(400,'INVALID_RESERVATION','Indica motivo y entre 1 y 50 productos distintos.');
  const seen=new Set<string>();
  const lines=input.lines.map(line=>{
    if(typeof line.productId!=='string'||!uuid.test(line.productId)||!Number.isInteger(line.quantity)||line.quantity<1||line.quantity>1000000)
      throw new AppError(400,'INVALID_RESERVATION_LINE','Cada línea exige un producto y un entero entre 1 y 1.000.000.');
    const productId=line.productId.toLowerCase();
    if(seen.has(productId))throw new AppError(400,'DUPLICATE_PRODUCT','Cada producto solo puede aparecer una vez en la reserva.');
    seen.add(productId);
    return {productId,quantity:line.quantity};
  }).sort((a,b)=>a.productId<b.productId?-1:a.productId>b.productId?1:0);
  return {reason:input.reason,lines};
}
export function reservationFingerprint(resource:string,body:unknown) {
  return createHash('sha256').update(JSON.stringify({method:'POST',resource,body})).digest('hex');
}
