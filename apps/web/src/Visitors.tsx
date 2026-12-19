import { useEffect, useRef, useState, type ReactNode } from 'react';
import { api, ApiError, setCsrf, setVisitor } from './api';
import { switchVisitor } from './reservation-pending';
import type { User } from './types';
import './visitors.css';

type Session={user:User;csrfToken:string;visit:{remaining:number;expiresAt:string}};
type Action='reset'|'end';
export type Visit={user:User;expires:string;request:(action:Action)=>void};

function identify(session?:Session) {
  setCsrf(session?.csrfToken??'');
  setVisitor(session?.user.id??'');
  try { switchVisitor(sessionStorage,session?.user.id); }
  catch { /* El formulario bloquea el envío si no puede conservar su clave. */ }
}

export function Entrance({duration,begin,busy,message,error}:{
  duration:number;begin:()=>void;busy:boolean;message:string;error:string;
}) {
  return <main className="login-shell visitor-login">
    <section className="login-card">
      <div className="eyebrow">Inventario y reservas</div>
      <h1>¿Cuántas unidades quedan libres?</h1>
      <p>Para equipos de almacén y ventas que necesitan preparar pedidos sin reservar dos veces las mismas unidades.</p>
      <p className="muted">Consulta existencias, reserva uno o varios productos y comprueba qué cambia al confirmar o cancelar.</p>
      {message&&<p role="status" className="message success">{message}</p>}
      {error&&<p role="alert" className="message error">{error}</p>}
      <button disabled={busy} onClick={begin}>{busy?'Preparando tu almacén…':'Explorar demostración'}</button>
      <p className="footnote">Datos ficticios · Sin registro · Sesión privada de {Math.ceil(duration/60)} min</p>
    </section>
    <aside className="login-aside example" aria-label="Ejemplo de disponibilidad">
      <div>
        <span className="example-tag">ALM-CAJA-40L</span>
        <h2>Caja apilable de 40 L</h2>
        <div className="units" aria-hidden="true">{Array.from({length:10},(_,i)=><span key={i}/>)}</div>
        <div className="example-counts"><span><b>10</b> físicas</span><span><b>3</b> reservadas</span><span><b>7</b> disponibles</span></div>
        <p>Al reservar tres cajas, las diez siguen en el almacén. Puedes ofrecer siete a otro pedido.</p>
      </div>
    </aside>
  </main>;
}

export function QuickGuide({reserve}:{reserve:()=>void}) {
  return <details className="quick-guide">
    <summary>Cómo probar una reserva</summary>
    <ol>
      <li>Elige la caja apilable y reserva 3 unidades. Usa un motivo ficticio como «Preparar envío».</li>
      <li>Comprueba el saldo. Si partes de 10 cajas físicas, quedan 3 reservadas y 7 disponibles.</li>
      <li>Confirma el envío para descontar las cajas físicas o cancela para liberarlas. Consulta el historial en el detalle del producto.</li>
    </ol>
    <button className="small" onClick={reserve}>Probar con la caja apilable</button>
  </details>;
}

function ConfirmVisit({action,close,accept}:{action:Action;close:()=>void;accept:()=>void}) {
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const node=dialog.current!;node.showModal();return()=>node.close();},[]);
  const reset=action==='reset';
  return <dialog ref={dialog} className="visit-confirm" aria-labelledby="visit-title" onCancel={close}>
    <h2 id="visit-title">{reset?'¿Reiniciar la demostración?':'¿Finalizar la visita?'}</h2>
    <p>Se perderán las reservas y los cambios de esta visita. {reset?'Volverás al catálogo inicial.':'La plaza quedará libre.'}</p>
    <div className="actions">
      <button className="secondary" onClick={close}>Seguir explorando</button>
      <button onClick={accept}>{reset?'Reiniciar':'Finalizar'}</button>
    </div>
  </dialog>;
}

export function VisitorPortal({duration,children}:{duration:number;children:(visit:Visit)=>ReactNode}) {
  const [session,setSession]=useState<Session|null>(null);
  const [checking,setChecking]=useState(true), [busy,setBusy]=useState(false);
  const [error,setError]=useState(''), [message,setMessage]=useState('');
  const [action,setAction]=useState<Action|null>(null);
  function finish(text:string) {
    identify();setSession(null);setAction(null);setError('');setMessage(text);
  }
  function resume(data:Session) {
    identify(data);setSession(data);setError('');
  }
  useEffect(()=>{
    let live=true;
    void api<Session>('/session').then(data=>{if(live) resume(data);}).catch(err=>{
      if(!live) return;
      if(err instanceof ApiError && err.status===401) identify();
      else setError('No se pudo consultar la visita. Comprueba la conexión e inténtalo de nuevo.');
    }).finally(()=>{if(live) setChecking(false);});
    return()=>{live=false;};
  },[]);
  useEffect(()=>{
    if(!session) return;
    const revoke=()=>finish('La visita ha finalizado. Puedes empezar otra con el catálogo inicial.');
    const timer=window.setTimeout(revoke,session.visit.remaining*1000);
    const check=()=>{
      if(!document.hidden) void api('/session').catch(()=>{ /* Un fallo de red conserva la sesión. */ });
    };
    document.addEventListener('visibilitychange',check);
    window.addEventListener('p12.session-revoked',revoke);
    return()=>{
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange',check);
      window.removeEventListener('p12.session-revoked',revoke);
    };
  },[session]);
  async function change(operation:'start'|Action) {
    setAction(null);setBusy(true);setError('');setMessage('');
    try {
      if(operation==='end') {
        await api('/logout','POST');
        finish('Visita finalizada. El almacén vuelve a su estado inicial.');
      } else {
        await api('/demo/'+operation,'POST',{});
        if(operation==='reset') {identify();setSession(null);}
        resume(await api<Session>('/session'));
        if(operation==='reset') setMessage('Demostración reiniciada. Se han recuperado las existencias iniciales.');
      }
    } catch(err) {
      setError(err instanceof ApiError?err.message:'No se pudo confirmar la respuesta. Recarga para recuperar la sesión vigente.');
    } finally {setBusy(false);}
  }
  if(checking || (busy && session)) return <main className="login-shell"><p role="status">Actualizando visita…</p></main>;
  if(!session) return <Entrance duration={duration} busy={busy} message={message} error={error} begin={()=>void change('start')}/>;
  return <>
    {error&&<div role="alert" className="message error">{error} <button className="small secondary" onClick={()=>window.location.reload()}>Recargar sesión</button></div>}
    {message&&<div role="status" className="message success">{message}</div>}
    {children({user:session.user,expires:new Date(session.visit.expiresAt).toLocaleTimeString('es-ES',
      {hour:'2-digit',minute:'2-digit'}),request:setAction})}
    {action&&<ConfirmVisit action={action} close={()=>setAction(null)} accept={()=>void change(action)}/>}
  </>;
}
