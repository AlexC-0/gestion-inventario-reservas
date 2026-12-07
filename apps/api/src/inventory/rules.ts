import { createHash } from 'node:crypto';
import { AppError } from '../errors.js';
export type MovementInput={ type:'IN'|'OUT'; quantity:number; reason:string };
export function normalizeSku(value:string): string {
  const sku=value.trim().toUpperCase();
  if(!/^[A-Z0-9][A-Z0-9._-]{0,63}$/.test(sku)) throw new AppError(400,'INVALID_SKU','SKU: usa de 1 a 64 letras, números, puntos, guiones o guiones bajos.');
  return sku;
}
export function nextPhysical(physical:number,reserved:number,type:'IN'|'OUT',quantity:number):number {
  if(!Number.isInteger(quantity)||quantity<1||quantity>1000000)
    throw new AppError(400,'INVALID_QUANTITY','La cantidad debe ser un entero entre 1 y 1.000.000.');
  if(type==='OUT' && physical-reserved<quantity)
    throw new AppError(409,'INSUFFICIENT_STOCK','No hay unidades disponibles suficientes.');
  const next=physical+(type==='IN' ? quantity : -quantity);
  if(next>1000000000) throw new AppError(409,'STOCK_LIMIT','El saldo máximo es 1.000.000.000.');
  return next;
}
export function movementFingerprint(productId:string,input:MovementInput):string {
  // Se construye un cuerpo canónico con campos ordenados y tipos validados.
  return createHash('sha256').update(JSON.stringify({
    method:'POST',resource:'/api/products/'+productId.toLowerCase()+'/movements',
    body:{quantity:input.quantity,reason:input.reason,type:input.type},
  })).digest('hex');
}
