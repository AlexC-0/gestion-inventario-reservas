import { describe,it,expect } from 'vitest';
import { canonicalReservation,reservationFingerprint } from '../../apps/api/src/reservations/rules.js';
import { readPending,savePending,clearPending,type ReservationPending } from '../../apps/web/src/reservation-pending.js';
const a='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',b='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
describe('reservas canónicas',()=>{
  it('ordena UUID normalizados y conserva una huella ante reordenación',()=>{
    const first=canonicalReservation({reason:'Pedido ficticio',lines:[{productId:b.toUpperCase(),quantity:2},{productId:a,quantity:3}]});
    const second=canonicalReservation({reason:'Pedido ficticio',lines:[{productId:a.toUpperCase(),quantity:3},{productId:b,quantity:2}]});
    expect(first).toEqual(second);
    expect(reservationFingerprint('/api/reservations',first)).toBe(reservationFingerprint('/api/reservations',second));
    expect(()=>canonicalReservation({reason:'x',lines:[{productId:a,quantity:1},{productId:a.toUpperCase(),quantity:2}]})).toThrow('una vez');
  });
  it('rechaza cantidades y cardinalidades fuera del dominio',()=>{
    for(const quantity of [0,-1,1.5,NaN,1000001])expect(()=>canonicalReservation({reason:'x',lines:[{productId:a,quantity}]})).toThrow();
    expect(()=>canonicalReservation({reason:'x',lines:[]})).toThrow();
    expect(()=>canonicalReservation({reason:'x',lines:Array.from({length:51},()=>({productId:a,quantity:1}))})).toThrow();
    expect(canonicalReservation({reason:'x',lines:[{productId:a,quantity:1000000}]}).lines[0]?.quantity).toBe(1000000);
  });
  it('conserva motivo exacto y el recurso separa cancelación de creación',()=>{
    const body=canonicalReservation({reason:'x',lines:[{productId:a,quantity:1}]});
    expect(reservationFingerprint('/api/reservations',body)).not.toBe(reservationFingerprint('/api/reservations',{...body,reason:'x '}));
    expect(reservationFingerprint('/api/reservations',{reason:'x'})).not.toBe(reservationFingerprint('/api/reservations/'+a+'/cancel',{reason:'x'}));
  });
});
describe('intenciones pendientes de presentación',()=>{
  it('separa actor y operación sin sobrescribir movimientos y conserva cuerpo/clave al recargar',()=>{
    const data=new Map<string,string>([['p12.pending.actor-a','movimiento anterior']]);
    const storage={getItem:(key:string)=>data.get(key)??null,setItem:(key:string,value:string)=>{data.set(key,value);},removeItem:(key:string)=>{data.delete(key);}};
    const create:ReservationPending={actorId:'actor-a',kind:'reservation-create',key:'key-1',resource:'/reservations',body:{reason:'x',lines:[{productId:a,quantity:2}]}};
    const cancel:ReservationPending={actorId:'actor-a',kind:'reservation-cancel',key:'key-2',resource:'/reservations/'+b+'/cancel',body:{reason:'Cancelación ficticia'}};
    const confirmation:ReservationPending={actorId:'actor-a',kind:'reservation-confirm',key:'key-3',resource:'/reservations/'+b+'/confirm',body:{reason:'Confirmación ficticia'}};
    savePending(storage,create);savePending(storage,cancel);savePending(storage,confirmation);
    expect(readPending(storage,'actor-a','reservation-confirm')).toEqual(confirmation);
    expect(readPending(storage,'actor-a','reservation-create')).toEqual(create);
    expect(readPending(storage,'actor-a','reservation-cancel')).toEqual(cancel);
    expect(readPending(storage,'actor-b','reservation-create')).toBeNull();
    clearPending(storage,'actor-a','reservation-create');
    expect(readPending(storage,'actor-a','reservation-cancel')).toEqual(cancel);
    expect(data.get('p12.pending.actor-a')).toBe('movimiento anterior');
    expect(readPending(storage,'actor-a','reservation-confirm')).toEqual(confirmation);
    data.set('p12.pending.reservation-create.actor-a',JSON.stringify({...create,actorId:'actor-b'}));
    expect(()=>readPending(storage,'actor-a','reservation-create')).toThrow('inválida');
  });
});
