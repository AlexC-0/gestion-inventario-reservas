import { useEffect,useState,type FormEvent } from 'react';
import { api,ApiError } from './api';
import type { Product,User } from './types';
import { readPending,savePending,clearPending,type ReservationPending,type PendingKind } from './reservation-pending';
type Reservation={id:string;status:'ACTIVE'|'CANCELLED'|'CONFIRMED';createdBy:string;creator:string;createdAt:string;reason:string;lineCount?:number;
  cancelledAt?:string;cancelReason?:string;confirmedAt?:string;confirmReason?:string;confirmedBy?:string;
  movements?:{id:string;productId:string;reservationLineId:string;quantity:number;compensationId:string|null}[];
  lines?:{productId:string;sku:string;name:string;quantity:number;physical:number;reserved:number;available:number}[];
  events?:{id:string;type:string;actor:string;reason:string;createdAt:string}[]};
type List={items:Reservation[];page:number;hasNext:boolean};
const states={ACTIVE:'Activa',CANCELLED:'Cancelada',CONFIRMED:'Confirmada'};
const eventNames:Record<string,string>={CREATED:'Creación',CANCELLED:'Cancelación',CONFIRMED:'Confirmación'};
const format=new Intl.NumberFormat('es-ES');
const message=(error:unknown)=>error instanceof ApiError?error.message+' ['+error.code+' · '+error.requestId+']':'No se pudo confirmar la respuesta. Reintenta la misma intención sin cambiar su clave.';
export function Reservations({user,products,refreshProducts,visitor=false,preset}:{visitor?:boolean;preset?:Product|null;user:User;products:Product[];refreshProducts:()=>Promise<boolean>}) {
  const [list,setList]=useState<List|null>(null),[detail,setDetail]=useState<Reservation|null>(null);
  const [filter,setFilter]=useState(''),[scope,setScope]=useState(visitor?'mine':'team'),[page,setPage]=useState(1);
  const [creating,setCreating]=useState(!!preset),[lines,setLines]=useState([{productId:preset?.id??'',quantity:'1'}]),[reason,setReason]=useState(''),[cancelReason,setCancelReason]=useState(''),[confirmReason,setConfirmReason]=useState('');
  const [createPending,setCreatePending]=useState<ReservationPending|null>(null),[cancelPending,setCancelPending]=useState<ReservationPending|null>(null),[confirmPending,setConfirmPending]=useState<ReservationPending|null>(null);
  const [pendingError,setPendingError]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const [busy,setBusy]=useState(false),[loading,setLoading]=useState(false);
  const canCreate=user.role==='SALES'||user.role==='ADMIN';
  const canCancel=canCreate&&detail?.status==='ACTIVE'&&(user.role==='ADMIN'||detail?.createdBy===user.id);
  const listPath='/reservations?scope='+scope+'&page='+page+(filter?'&status='+filter:'');
  useEffect(()=>{
    try{
      const creation=readPending(sessionStorage,user.id,'reservation-create'),cancellation=readPending(sessionStorage,user.id,'reservation-cancel');
      setCreatePending(creation);setCancelPending(cancellation);setConfirmPending(readPending(sessionStorage,user.id,'reservation-confirm'));
      if(creation?.kind==='reservation-create'){
        setReason(creation.body.reason);setLines(creation.body.lines.map(line=>({productId:line.productId,quantity:String(line.quantity)})));
        setCreating(true);
      }
    }catch{setPendingError(true);setError('No se puede leer una intención pendiente. Revisa la historia antes de descartarla explícitamente.');}
  },[user.id]);
  useEffect(()=>{
    let cancelled=false;setLoading(true);
    void api<List>(listPath).then(value=>{if(!cancelled)setList(value);}).catch(err=>{if(!cancelled)setError(message(err));})
      .finally(()=>{if(!cancelled)setLoading(false);});
    return()=>{cancelled=true;};
  },[listPath]);
  async function load(id?:string){
    setLoading(true);
    try{
      const latest=await api<List>(listPath);setList(latest);
      const refreshed=await refreshProducts();
      if(id)setDetail(await api<Reservation>('/reservations/'+id));
      return refreshed;
    }catch(err){setError(message(err));return false;}
    finally{setLoading(false);}
  }
  async function open(id:string){
    setError('');setLoading(true);
    try{setDetail(await api<Reservation>('/reservations/'+id));setCancelReason('');setCreating(false);}
    catch(err){setError(message(err));}
    finally{setLoading(false);}
  }
  async function execute(intention:ReservationPending){
    setBusy(true);setError('');setNotice('');
    try{
      const response=await api<Reservation>(intention.resource,'POST',intention.body,intention.key);
      clearPending(sessionStorage,user.id,intention.kind);
      if(intention.kind==='reservation-create'){
        setCreatePending(null);setCreating(false);
        if(visitor){setLines([{productId:'',quantity:'1'}]);setReason('');}
      }
      else if(intention.kind==='reservation-cancel'){setCancelPending(null);setCancelReason('');}else{setConfirmPending(null);setConfirmReason('');}
      const refreshed=await load(response.id);
      setNotice((intention.kind==='reservation-create'?'Solicitud de creación completada.':intention.kind==='reservation-cancel'?'Cancelación completada.':'Confirmación completada.')+
        (refreshed?' Estado y existencias actualizados.':' No se pudo actualizar toda la consulta; vuelve a consultar el estado.'));
    }catch(err){
      const invalid=visitor && err instanceof ApiError && ['INSUFFICIENT_STOCK','DUPLICATE_PRODUCT','VALIDATION_ERROR','INVALID_RESERVATION'].includes(err.code);
      if(invalid && intention.kind==='reservation-create') {
        clearPending(sessionStorage,user.id,intention.kind);
        setCreatePending(null);
        setError(err.code==='INSUFFICIENT_STOCK'?'No hay suficientes unidades. Revisa las cantidades de cada línea. No se ha reservado ningún producto.':err.message);
      } else setError(visitor && err instanceof ApiError?err.message:message(err));
      // El conflicto conserva cantidades y clave, pero actualiza la disponibilidad consultada.
      if(err instanceof ApiError&&err.status===409){
        await refreshProducts();
        if(detail)try{setDetail(await api<Reservation>('/reservations/'+detail.id));}catch{/* Se conserva el conflicto original. */}
      }
    }finally{setBusy(false);}
  }
  async function submitCreate(event:FormEvent){
    event.preventDefault();
    if(visitor && !reason.trim()){setError('Indica un motivo para la reserva.');return;}
    let intention=createPending;
    if(!intention){
      intention={actorId:user.id,kind:'reservation-create',key:crypto.randomUUID(),resource:'/reservations',
        body:{reason:reason.trim(),lines:lines.map(line=>({productId:line.productId,quantity:Number(line.quantity)}))}};
      try{savePending(sessionStorage,intention);setCreatePending(intention);}
      catch{setError('No se pudo conservar la intención. No se ha enviado ninguna solicitud.');return;}
    }
    await execute(intention);
  }
  async function submitCancel(event:FormEvent){
    event.preventDefault();if(!detail)return;
    if(visitor && !cancelReason.trim()){setError('Indica el motivo de la cancelación.');return;}
    let intention=cancelPending;
    if(!intention){
      intention={actorId:user.id,kind:'reservation-cancel',key:crypto.randomUUID(),resource:'/reservations/'+detail.id+'/cancel',body:{reason:cancelReason.trim()}};
      try{savePending(sessionStorage,intention);setCancelPending(intention);}
      catch{setError('No se pudo conservar la cancelación. No se ha enviado ninguna solicitud.');return;}
    }
    await execute(intention);
  }
  async function submitConfirm(event:FormEvent){
    event.preventDefault();if(!detail)return;
    if(visitor && !confirmReason.trim()){setError('Indica el motivo de la confirmación.');return;}
    let intention=confirmPending;
    if(!intention){
      intention={actorId:user.id,kind:'reservation-confirm',key:crypto.randomUUID(),resource:'/reservations/'+detail.id+'/confirm',body:{reason:confirmReason.trim()}};
      try{savePending(sessionStorage,intention);setConfirmPending(intention);}catch{setError('No se pudo conservar la confirmación; no se ha enviado.');return;}
    }
    await execute(intention);
  }
  function discard(kind:PendingKind){
    try{
      clearPending(sessionStorage,user.id,kind);
      if(kind==='reservation-create')setCreatePending(null);else if(kind==='reservation-cancel')setCancelPending(null);else setConfirmPending(null);
      setNotice('Intención descartada. Si se perdió una respuesta, consulta la historia antes de iniciar otra equivalente.');
    }catch{setError('No se pudo retirar la intención del almacenamiento local.');}
  }
  return <>
    <div className="eyebrow">INVENTARIO / RESERVAS</div>
    <div className="page-heading"><div><h1>{detail?'Detalle de reserva':'Reservas de existencias'}</h1>
      <p className="muted">Reservar retiene disponibilidad. Cancelar libera unidades sin mover el físico.</p></div>
      {detail?<button className="secondary" onClick={()=>{setDetail(null);setNotice('');}}>Volver a reservas</button>
        :canCreate&&<button onClick={()=>{setCreating(!creating);setDetail(null);}} disabled={busy}>+ Nueva reserva</button>}</div>
    {!canCreate&&<p className="message pending">Solo lectura: Operaciones consulta reservas; no puede crearlas, cancelarlas ni confirmarlas.</p>}
    {error&&<div role="alert" className="message error">{error}</div>}
    {notice&&<div role="status" className="message success">{notice}</div>}
    {pendingError&&<div className="message pending"><p>Las intenciones de movimientos se conservan por separado. Tras revisar la historia puedes retirar los datos de reserva que no se pudieron leer.</p>
      <button className="secondary" onClick={()=>{discard('reservation-create');discard('reservation-cancel');discard('reservation-confirm');setPendingError(false);}}>Descartar datos pendientes de reservas</button></div>}
    {[createPending,cancelPending,confirmPending].filter((item):item is ReservationPending=>item!==null).map(item=><div className="message pending" key={item.kind}>
      <strong>{item.kind==='reservation-create'?'Creación de reserva pendiente':item.kind==='reservation-cancel'?'Cancelación pendiente':'Confirmación pendiente'}</strong>
      <p>{item.body.reason}. Una respuesta perdida puede haber confirmado la operación. Reintenta con la misma intención.</p>
      <div className="actions"><button disabled={busy||!canCreate} onClick={()=>void execute(item)}>Reintentar {item.kind==='reservation-create'?'creación de reserva':item.kind==='reservation-cancel'?'cancelación':'confirmación'}</button>
        <button className="secondary" disabled={busy} onClick={()=>discard(item.kind)}>Descartar {item.kind==='reservation-create'?'creación pendiente':item.kind==='reservation-cancel'?'cancelación pendiente':'confirmación pendiente'}</button></div>
    </div>)}
    {loading&&<p role="status">Cargando reservas y existencias…</p>}
    {creating&&canCreate&&!detail&&<section className="panel"><h2>Nueva reserva multilínea</h2><form onSubmit={event=>void submitCreate(event)}>
      <fieldset disabled={busy||!!createPending||pendingError}>
        {lines.map((line,index)=>{
          const product=products.find(value=>value.id===line.productId);
          const missing=visitor&&product?Math.max(0,Number(line.quantity)-product.available):0;
          return <div className="reserve-line" key={index}><label>Producto línea {index+1}<select aria-label={'Producto línea '+(index+1)} value={line.productId} required onChange={event=>setLines(lines.map((value,i)=>i===index?{...value,productId:event.target.value}:value))}>
            <option value="">Selecciona un producto activo</option>
            {products.filter(value=>value.active||value.id===line.productId).map(value=><option key={value.id} value={value.id} disabled={!value.active||lines.some((other,i)=>i!==index&&other.productId===value.id)}>{value.sku} · {value.name}{!value.active?' (inactivo)':''}</option>)}
          </select></label>
          <label>Cantidad línea {index+1}<input type="number" min="1" max="1000000" step="1" required value={line.quantity} onChange={event=>setLines(lines.map((value,i)=>i===index?{...value,quantity:event.target.value}:value))}/></label>
          <p className={'line-stock'+(missing?' shortage':'')} aria-live="polite" aria-label={'Disponibilidad línea '+(index+1)}>{product?'Disponible '+format.format(product.available)+' · Físico '+format.format(product.physical)+' · Reservado '+format.format(product.reserved):'Selecciona un producto para consultar existencias.'}{missing>0&&<strong> · {missing===1?'Falta 1 unidad.':'Faltan '+format.format(missing)+' unidades.'}</strong>}</p>
          <button type="button" className="secondary small" disabled={lines.length===1} onClick={()=>setLines(lines.filter((_,i)=>i!==index))} aria-label={'Quitar línea '+(index+1)}>Quitar</button>
          </div>;
        })}
        <button type="button" className="secondary" disabled={lines.length>=50||(visitor&&lines.length>=products.length)} onClick={()=>setLines([...lines,{productId:'',quantity:'1'}])}>Añadir línea</button>
        <label className="reserve-reason">Motivo de reserva<textarea aria-label="Motivo de reserva" placeholder={visitor?'Ej. Preparar envío':undefined} required maxLength={500} value={reason} onChange={event=>setReason(event.target.value)} rows={2}/></label>
        <button>Crear reserva</button>
      </fieldset></form></section>}
    {!detail&&<section className="panel"><div className="panel-heading"><h2>{visitor?'Mis reservas':'Reservas del equipo'}</h2><div className="reservation-filters">
      <label>Estado<select aria-label="Estado" value={filter} onChange={event=>{setFilter(event.target.value);setPage(1);}}><option value="">Todos</option><option value="ACTIVE">Activas</option><option value="CANCELLED">Canceladas</option><option value="CONFIRMED">Confirmadas</option></select></label>
      {!visitor&&<label>Ámbito<select aria-label="Ámbito" value={scope} onChange={event=>{setScope(event.target.value);setPage(1);}}><option value="team">Equipo</option><option value="mine">Propias</option></select></label>}</div></div>
      <div className="table-scroll" tabIndex={visitor?0:undefined}><table><thead><tr><th>Referencia / motivo</th><th>Estado</th><th>Creador / fecha</th><th>Líneas</th><th>Detalle</th></tr></thead><tbody>
        {list?.items.map(item=><tr key={item.id}><td><strong>{item.id.slice(0,8)}</strong><small>{item.reason}</small></td><td><span className={'badge '+(item.status==='ACTIVE'?'active':'')}>{states[item.status]}</span></td>
          <td>{item.creator}<small>{new Date(item.createdAt).toLocaleString('es-ES')}</small></td><td>{item.lineCount}</td><td><button className="text-button" aria-label={'Ver reserva '+item.id.slice(0,8)} onClick={()=>void open(item.id)}>Ver reserva →</button></td></tr>)}
      </tbody></table></div>
      {!loading&&list?.items.length===0&&<p className="empty">No hay reservas para estos filtros.</p>}
      <div className="pagination"><button className="secondary small" disabled={loading||page===1} onClick={()=>setPage(page-1)}>Anterior</button><span>Página {page}</span><button className="secondary small" disabled={loading||!list?.hasNext} onClick={()=>setPage(page+1)}>Siguiente</button></div>
    </section>}
    {detail&&<>
      <section className="panel"><div className="panel-heading"><h2>Reserva {detail.id.slice(0,8)}</h2><span className={'badge '+(detail.status==='ACTIVE'?'active':'')} aria-label="Estado de reserva">{states[detail.status]}</span></div>
        <p><strong>{detail.creator}</strong> · {new Date(detail.createdAt).toLocaleString('es-ES')} · {detail.reason}</p>
        <div className="table-scroll" tabIndex={visitor?0:undefined}><table><thead><tr><th>Producto / SKU</th><th>Reservadas en esta reserva</th><th>Físicas</th><th>Reservadas totales</th><th>Disponibles</th></tr></thead><tbody>
          {detail.lines?.map(line=><tr key={line.productId}><td><strong>{line.name}</strong><small>{line.sku}</small></td><td>{line.quantity}</td><td>{line.physical}</td><td>{line.reserved}</td><td>{line.available}</td></tr>)}
        </tbody></table></div>
        <p className="footnote">Las cantidades originales son históricas. Las existencias corresponden a la consulta actual.</p>
      </section>
      {detail.status==='CONFIRMED'&&<section className="panel"><h2>Confirmación registrada</h2><p>{detail.confirmReason} · {detail.confirmedAt&&new Date(detail.confirmedAt).toLocaleString('es-ES')}</p>{!visitor&&<><p>Actor: {detail.confirmedBy}</p><p>La compensación de una salida conserva esta reserva confirmada.</p></>}<ul>{detail.movements?.map(m=><li key={m.id}>{visitor?detail.lines?.find(line=>line.productId===m.productId)?.name:'Salida '+m.id+' · Línea '+m.reservationLineId} · {m.quantity} unidades{m.compensationId?' · Compensación: '+m.compensationId:''}</li>)}</ul></section>}
      {canCancel&&<section className="panel"><h2>Confirmar reserva</h2><p>{visitor?'Descuenta las unidades del almacén y cierra la reserva. Las disponibles no cambian.':'Consume todas las unidades retenidas. El estado confirmado es terminal.'}</p><form onSubmit={event=>void submitConfirm(event)}><fieldset disabled={busy||!!confirmPending||!!cancelPending||pendingError}><label>Motivo de confirmación<textarea aria-label="Motivo de confirmación" value={confirmReason} onChange={event=>setConfirmReason(event.target.value)} maxLength={500} required rows={2}/></label><button>Confirmar reserva</button></fieldset></form></section>}
      {canCancel&&<section className="panel"><h2>Cancelar reserva</h2>{visitor&&<p>Libera todas las unidades retenidas. La cancelación es definitiva.</p>}<form onSubmit={event=>void submitCancel(event)}><fieldset disabled={busy||!!cancelPending||!!confirmPending||pendingError}>
        <label>Motivo de cancelación<textarea aria-label="Motivo de cancelación" value={cancelReason} onChange={event=>setCancelReason(event.target.value)} maxLength={500} required rows={2}/></label><button>Cancelar reserva</button>
      </fieldset></form></section>}
      {canCreate&&detail.status==='ACTIVE'&&!canCancel&&<p className="message pending">Esta reserva pertenece a otro usuario. Solo Administración puede cancelarla o confirmarla.</p>}
      <section className="panel"><h2>Historia de la reserva</h2><div className="table-scroll" tabIndex={visitor?0:undefined}><table><thead><tr><th>Evento</th><th>Actor / fecha</th><th>Motivo</th></tr></thead><tbody>
        {detail.events?.map(event=><tr key={event.id}><td>{eventNames[event.type]??event.type}</td><td>{event.actor}<small>{new Date(event.createdAt).toLocaleString('es-ES')}</small></td><td>{event.reason}</td></tr>)}
      </tbody></table></div></section>
    </>}
  </>;
}
