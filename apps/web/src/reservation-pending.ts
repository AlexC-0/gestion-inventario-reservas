export type CreateBody={reason:string;lines:{productId:string;quantity:number}[]};
export type ReservationPending=
  {actorId:string;kind:'reservation-create';key:string;resource:'/reservations';body:CreateBody}
  |{actorId:string;kind:'reservation-cancel'|'reservation-confirm';key:string;resource:string;body:{reason:string}};
export type PendingKind=ReservationPending['kind'];
type StoragePort=Pick<Storage,'getItem'|'setItem'|'removeItem'>;
const slot=(actorId:string,kind:PendingKind)=>'p12.pending.'+kind+'.'+actorId;
export function readPending(storage:StoragePort,actorId:string,kind:PendingKind):ReservationPending|null {
  const raw=storage.getItem(slot(actorId,kind));
  if(!raw)return null;
  const item=JSON.parse(raw) as ReservationPending;
  if(item.actorId!==actorId||item.kind!==kind||typeof item.key!=='string'||!item.key||typeof item.resource!=='string'
    ||!item.body||typeof item.body.reason!=='string')throw new Error('Intención pendiente inválida');
  if(kind==='reservation-create'&&(item.kind!=='reservation-create'||item.resource!=='/reservations'
    ||!Array.isArray(item.body.lines)||item.body.lines.length<1||item.body.lines.length>50
    ||item.body.lines.some(line=>typeof line.productId!=='string'||!Number.isInteger(line.quantity)||line.quantity<1||line.quantity>1000000)))
    throw new Error('Creación pendiente inválida');
  if(kind==='reservation-cancel'&&!/^\/reservations\/[a-f0-9-]{36}\/cancel$/i.test(item.resource))throw new Error('Cancelación pendiente inválida');
  if(kind==='reservation-confirm'&&!/^\/reservations\/[a-f0-9-]{36}\/confirm$/i.test(item.resource))throw new Error('Confirmación pendiente inválida');
  return item;
}
export function savePending(storage:StoragePort,item:ReservationPending) {storage.setItem(slot(item.actorId,item.kind),JSON.stringify(item));}
export function clearPending(storage:StoragePort,actorId:string,kind:PendingKind) {storage.removeItem(slot(actorId,kind));}

export function switchVisitor(storage:StoragePort,actorId?:string) {
  const key='inventory.visit.actor';
  const previous=storage.getItem(key);
  if(previous && previous!==actorId) {
    for(const kind of ['reservation-create','reservation-cancel','reservation-confirm'] as const)
      clearPending(storage,previous,kind);
  }
  if(actorId) storage.setItem(key,actorId);
  else storage.removeItem(key);
}
