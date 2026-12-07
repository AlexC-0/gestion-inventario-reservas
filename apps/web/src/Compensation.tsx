import { useEffect,useState,type FormEvent } from 'react';
import { api,ApiError } from './api';
type Intention={actorId:string;productId:string;movementId:string;key:string;body:{reason:string}};
export function Compensation({actorId,productId,movementId,onDone}:{actorId:string;productId:string;movementId:string|null;onDone:(productId:string)=>Promise<void>}){
 const slot='p12.pending.movement-compensation.'+actorId;
 const [pending,setPending]=useState<Intention|null>(null),[reason,setReason]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 useEffect(()=>{try{const raw=sessionStorage.getItem(slot);if(raw){const saved=JSON.parse(raw) as Intention;if(saved.actorId!==actorId||typeof saved.key!=='string'||typeof saved.productId!=='string'||!/^[a-f0-9-]{36}$/i.test(saved.movementId)||typeof saved.body?.reason!=='string')throw new Error('Intención inválida');setPending(saved);}}catch{setError('No se pudo recuperar la compensación pendiente. Consulta el historial antes de descartarla.');}},[slot,actorId]);
 async function execute(intention:Intention){
  setBusy(true);setError('');setNotice('');
  try{await api('/movements/'+intention.movementId+'/compensate','POST',intention.body,intention.key);sessionStorage.removeItem(slot);setPending(null);setReason('');setNotice('Compensación registrada. El original y el estado de la reserva se conservan.');await onDone(intention.productId);}
  catch(e){setError(e instanceof ApiError?e.message+' ['+e.code+']':'Respuesta no confirmada. Reintenta la misma intención.');}
  finally{setBusy(false);}
 }
 async function submit(event:FormEvent){event.preventDefault();if(!movementId)return;const intention={actorId,productId,movementId,key:crypto.randomUUID(),body:{reason:reason.trim()}};try{sessionStorage.setItem(slot,JSON.stringify(intention));setPending(intention);}catch{setError('No se pudo conservar la intención; no se ha enviado.');return;}await execute(intention);}
 return <section className="panel"><h2>Compensar movimiento</h2><p className="muted">Invierte la cantidad completa del original. Conserva las reservas; una reserva confirmada permanece confirmada.</p>
  {error&&<div role="alert" className="message error">{error}</div>}{notice&&<div role="status" className="message success">{notice}</div>}
  {pending&&<div className="message pending"><strong>Compensación pendiente: {pending.movementId}</strong><p>{pending.body.reason}</p><div className="actions"><button disabled={busy} onClick={()=>void execute(pending)}>Reintentar compensación</button><button className="secondary" disabled={busy} onClick={()=>{sessionStorage.removeItem(slot);setPending(null);setNotice('Intención descartada. Revisa el historial antes de repetir.');}}>Descartar compensación pendiente</button></div></div>}
  {movementId?<form onSubmit={e=>void submit(e)}><fieldset disabled={busy||!!pending}><p>Original: <code>{movementId}</code></p><label>Motivo de compensación<textarea value={reason} onChange={e=>setReason(e.target.value)} required maxLength={500}/></label><button>Registrar compensación completa</button></fieldset></form>:<p>Selecciona un movimiento del historial para corregirlo.</p>}
 </section>;
}
