import { QuickGuide, VisitorPortal, type Visit } from './Visitors';
import { Users } from './Users';
import { Reconciliation } from './Reconciliation';
import { Compensation } from './Compensation';
import { Reservations } from './Reservations';
import type { User,Product } from './types';
import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError, setCsrf } from './api';
type History={items:{id:string;type:'IN'|'OUT';quantity:number;reason:string;actor:string;createdAt:string;origin:'MANUAL'|'CONFIRMATION'|'COMPENSATION';reservationId:string|null;reservationLineId:string|null;originalMovementId:string|null;compensationId:string|null}[];page:number;hasNext:boolean};
type Pending={actorId:string;productId:string;key:string;body:{type:'IN'|'OUT';quantity:number;reason:string}};
const roleNames={OPERATIONS:'Operaciones',SALES:'Comercial',ADMIN:'Administración'};
const format=new Intl.NumberFormat('es-ES');
function describe(error:unknown) {
  return error instanceof ApiError ? error.message+' ['+error.code+(error.requestId?' · '+error.requestId:'')+']'
    : 'No se ha podido confirmar la respuesta. Comprueba la conexión y reintenta la misma operación.';
}
export function App() {
  const [mode,setMode]=useState<{mode?:string;duration?:number}|null>(null);
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    let live=true;
    void api<{mode?:string;duration?:number}>('/health').then(data=>{if(live)setMode(data);})
      .catch(()=>{if(live)setFailed(true);});
    return()=>{live=false;};
  },[]);
  if(failed)return <main className="login-shell"><section className="login-card">
    <p role="alert">No se pudo conectar con el almacén.</p>
    <button onClick={()=>window.location.reload()}>Volver a intentar</button></section></main>;
  if(!mode)return <main className="login-shell"><p role="status">Conectando con el almacén…</p></main>;
  if(mode.mode==='demo')return <VisitorPortal duration={mode.duration!}>
    {visit=><Workspace key={visit.user.id} visit={visit}/>}
  </VisitorPortal>;
  return <Workspace/>;
}

export function Workspace({visit}:{visit?:Visit}) {
  const [preset,setPreset]=useState<Product|null>(null);
  function reserve(product?:Product) {
    setPreset(product??null);setView('reservations');setSelected(null);setCreating(false);
  }
  const [view,setView]=useState<'inventory'|'reservations'|'users'|'reconciliation'>('inventory');
  const [user,setUser]=useState<User|null>(visit?.user??null),[checking,setChecking]=useState(!visit);
  const [products,setProducts]=useState<Product[]>([]),[selected,setSelected]=useState<Product|null>(null);
  const [history,setHistory]=useState<History|null>(null),[page,setPage]=useState(1);
  const [busy,setBusy]=useState(false),[loading,setLoading]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const [search,setSearch]=useState(''),[creating,setCreating]=useState(false);
  const [pending,setPending]=useState<Pending|null>(null);
  const [movementType,setMovementType]=useState<'IN'|'OUT'>('IN'),[quantity,setQuantity]=useState(''),[reason,setReason]=useState('');
  const [compensating,setCompensating]=useState<string|null>(null);
  function sessionRevoked(){setCsrf('');setUser(null);setView('inventory');setSelected(null);setProducts([]);setPending(null);setNotice('La sesión ha finalizado. Vuelve a acceder.');}
  useEffect(()=>{if(visit)return;window.addEventListener('p12.session-revoked',sessionRevoked);return()=>window.removeEventListener('p12.session-revoked',sessionRevoked);},[visit]);
  const canWrite=user?.role==='OPERATIONS'||user?.role==='ADMIN';
  async function session() {
    try {const value=await api<{user:User;csrfToken:string}>('/session');setUser(value.user);setCsrf(value.csrfToken);}
    catch(err) {if(!(err instanceof ApiError && err.status===401))setError(describe(err));}
    finally {setChecking(false);}
  }
  useEffect(()=>{if(!visit)void session();},[visit]);
  useEffect(()=>{
    if(!user)return;
    if(visit){void refresh();return;}
    try {
      const raw=sessionStorage.getItem('p12.pending.'+user.id);
      if(raw) {
        const saved=JSON.parse(raw) as Pending;
        if(saved.actorId!==user.id||typeof saved.key!=='string'||typeof saved.productId!=='string'
          ||!['IN','OUT'].includes(saved.body.type)||!Number.isInteger(saved.body.quantity)||typeof saved.body.reason!=='string')
          throw new Error('Invalid pending intention');
        setPending(saved);setNotice('Hay una operación pendiente. Abre su producto y reinténtala para conocer su resultado.');
      }
    } catch {setError('No se pudo recuperar la intención pendiente. Revisa el historial antes de registrar otro movimiento.');}
    void refresh();
  },[user]);
  useEffect(()=>{
    if(!selected)return;
    let cancelled=false;
    setLoading(true);
    void api<History>('/products/'+selected.id+'/history?page='+page)
      .then(result=>{if(!cancelled)setHistory(result);})
      .catch(err=>{if(!cancelled)setError(describe(err));})
      .finally(()=>{if(!cancelled)setLoading(false);});
    return ()=>{cancelled=true;};
  },[selected,page]);
  async function refresh(id?:string) {
    setLoading(true);
    try {
      const data=await api<{products:Product[]}>('/products');setProducts(data.products);
      if(id) {const detail=await api<Product>('/products/'+id);setSelected(detail);setPage(1);}
      return true;
    } catch(err) {setError(describe(err));return false;}
    finally {setLoading(false);}
  }
  async function login(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();const form=new FormData(event.currentTarget);
    setBusy(true);setError('');setNotice('');
    try {await api('/login','POST',{username:form.get('username'),password:form.get('password')});await session();}
    catch(err) {setError(describe(err));}
    finally {setBusy(false);}
  }
  async function logout() {
    setBusy(true);setError('');
    try {await api('/logout','POST');setCsrf('');setView('inventory');setUser(null);setSelected(null);setProducts([]);setPending(null);setNotice('Sesión cerrada.');}
    catch(err) {setError(describe(err));}
    finally {setBusy(false);}
  }
  async function saveProduct(event:FormEvent<HTMLFormElement>,product?:Product) {
    event.preventDefault();const form=new FormData(event.currentTarget);
    setBusy(true);setError('');setNotice('');
    try {
      const body=product?{name:form.get('name'),active:form.get('active')==='on',reason:form.get('catalogReason')}
        :{sku:form.get('sku'),name:form.get('name'),reason:form.get('catalogReason')};
      const saved=await api<Product>(product?'/products/'+product.id:'/products',product?'PATCH':'POST',body);
      setCreating(false);await refresh(saved.id);setNotice(product?'Catálogo actualizado.':'Producto creado con saldo cero.');
    } catch(err) {setError(describe(err));}
    finally {setBusy(false);}
  }
  async function submitMovement(event?:FormEvent) {
    event?.preventDefault();
    if(!user||(!selected&&!pending))return;
    setError('');setNotice('');
    let intention=pending;
    if(!intention) {
      intention={actorId:user.id,productId:selected!.id,key:crypto.randomUUID(),body:{type:movementType,quantity:Number(quantity),reason:reason.trim()}};
      try {sessionStorage.setItem('p12.pending.'+user.id,JSON.stringify(intention));}
      catch {setError('No se puede conservar la clave de operación en este navegador. Habilita sessionStorage antes de continuar.');return;}
      setPending(intention);
    }
    setBusy(true);
    try {
      await api('/products/'+intention.productId+'/movements','POST',intention.body,intention.key);
      sessionStorage.removeItem('p12.pending.'+user.id);setPending(null);
      setQuantity('');setReason('');const refreshed=await refresh(intention.productId);
      setNotice(refreshed?'Movimiento confirmado. Existencias e historial actualizados.':'Movimiento confirmado. No se pudo actualizar la consulta de existencias; recarga la página.');
    } catch(err) {setError(describe(err));}
    finally {setBusy(false);}
  }
  function discardPending() {
    if(!user)return;
    sessionStorage.removeItem('p12.pending.'+user.id);setPending(null);
    setNotice('Intención descartada. Consulta el historial antes de iniciar otro movimiento si hubo un fallo de conexión.');
  }
  function openProduct(product:Product) {setCompensating(null);setSelected(product);setHistory(null);setPage(1);setCreating(false);setError('');}
  const messages=<>{error&&<div role="alert" className="message error">{error}</div>}{notice&&<div role="status" className="message success">{notice}</div>}</>;
  if(checking)return <main className="login-shell"><p role="status">Comprobando sesión…</p></main>;
  if(!user)return <main className="login-shell">
    <section className="login-card"><div className="eyebrow">Inventario y reservas</div>
      <h1>Tu inventario,<br/>en orden.</h1><p className="muted">Accede al catálogo, registra movimientos y consulta la disponibilidad de tu equipo.</p>
      {messages}<form onSubmit={event=>void login(event)}>
        <label>Usuario<input name="username" autoComplete="username" required maxLength={80}/></label>
        <label>Contraseña<input name="password" type="password" autoComplete="current-password" required maxLength={256}/></label>
        <button disabled={busy}>{busy?'Accediendo…':'Entrar al inventario'}</button>
      </form><p className="footnote">Acceso del equipo · Datos ficticios</p>
    </section><div className="login-aside" aria-hidden="true"><div className="box-art">▧</div><span>Un registro claro.<br/>Cada unidad cuenta.</span></div>
  </main>;
  return <div className={visit?'app-shell visit':'app-shell'}>
    <aside className="sidebar"><a className="brand" href="/">Inventario<span>y reservas</span></a><p className="nav-label">ESPACIO DE TRABAJO</p>
      <button className="nav-item" aria-current={visit&&view==='inventory'?'page':undefined} onClick={()=>{setView('inventory');setSelected(null);setCreating(false);}}>▦ &nbsp; Catálogo</button>
      <button className="nav-item" aria-current={visit&&view==='reservations'?'page':undefined} onClick={()=>reserve()}>▤ &nbsp; Reservas</button>
      {canWrite&&<button className="nav-item" onClick={()=>setView('reconciliation')}>✓ &nbsp; Conciliación</button>}
      {user.role==='ADMIN'&&<button className="nav-item" onClick={()=>setView('users')}>♙ &nbsp; Usuarios y accesos</button>}
      <div className="sidebar-bottom"><span className="status-dot"/> Control de existencias<p>{visit?'Almacén privado de demostración':'Almacén del equipo'}<br/>Datos ficticios</p></div>
    </aside>
    <div className="workspace"><header className="topbar">{visit?<div className="visit-controls">
        <span><strong>Demostración</strong> · Datos ficticios <small>Hasta las {visit.expires}</small></span>
        <div className="actions">
          <button className="secondary small" onClick={()=>visit.request('reset')}>Reiniciar demostración</button>
          <button className="small" onClick={()=>visit.request('end')}>Finalizar visita</button>
        </div>
      </div>:<><span>Gestión de existencias</span><div className="session"><span>{user.displayName}<small>{roleNames[user.role]}</small></span><button className="secondary small" disabled={busy} onClick={()=>void logout()}>Cerrar sesión</button></div></>}</header>
      <main className="content">{view==='users'&&user.role==='ADMIN'?<Users onRevoked={sessionRevoked}/>:view==='reconciliation'&&canWrite?<Reconciliation/>:view==='reservations'?<Reservations user={user} products={products} refreshProducts={()=>refresh()} visitor={!!visit} preset={preset}/>:<><div className="eyebrow">INVENTARIO / {selected?'DETALLE':'CATÁLOGO'}</div>
        <div className="page-heading"><div><h1>{selected?selected.name:'Catálogo de productos'}</h1><p className="muted">{selected?selected.sku:'Existencias, disponibilidad y un historial para cada producto.'}</p></div>
          {selected?<div className="actions"><button className="secondary" onClick={()=>{setSelected(null);setCreating(false);}}>Volver al catálogo</button>
            {visit&&<button onClick={()=>reserve(selected)}>Reservar este producto</button>}</div>
            :canWrite&&<button disabled={busy} onClick={()=>setCreating(!creating)}>{creating?'Cerrar formulario':'+ Nuevo producto'}</button>}</div>
        {messages}
        {visit&&error&&<button className="secondary" onClick={()=>{setError('');void refresh(selected?.id);}}>Actualizar existencias</button>}
        {visit&&!selected&&products.length>0&&<QuickGuide reserve={()=>reserve(products.find(p=>p.sku==='ALM-CAJA-40L'))}/>}
        {pending&&<div className="message pending"><strong>Operación pendiente</strong><p>{pending.body.type==='IN'?'Entrada':'Salida'} de {pending.body.quantity} unidades · {pending.body.reason}. Una respuesta perdida puede haber confirmado el movimiento. Reintenta con su misma clave antes de iniciar otro.</p>
          <div className="actions"><button disabled={busy} onClick={()=>{const product=products.find(p=>p.id===pending.productId);if(product)openProduct(product);void submitMovement();}}>Reintentar operación pendiente</button>
          <button className="secondary" disabled={busy} onClick={discardPending}>Descartar intención pendiente</button></div></div>}
        {creating&&canWrite&&<section className="panel"><h2>Nuevo producto</h2><form className="catalog-form" onSubmit={event=>void saveProduct(event)}>
          <label>SKU<input name="sku" required maxLength={64} placeholder="ALM-CAJA-001"/></label><label>Nombre del producto<input name="name" required maxLength={160}/></label>
          <label>Motivo del alta<input name="catalogReason" required maxLength={500}/></label><button disabled={busy}>Crear producto</button>
        </form></section>}
        {!selected&&<section className="panel catalog"><div className="panel-heading"><h2>Productos <span className="count">{products.length}</span></h2><label className="search">Buscar producto<input value={search} onChange={event=>setSearch(event.target.value)} placeholder="Nombre o SKU"/></label></div>
          {loading&&<p role="status">Cargando catálogo…</p>}
          <div className="table-scroll" tabIndex={visit?0:undefined}><table><thead><tr><th>Producto / SKU</th><th>Estado</th><th>Físicas</th><th>Reservadas</th><th>Disponibles</th><th><span className="sr-only">Detalle</span></th></tr></thead><tbody>
            {products.filter(p=>(p.name+' '+p.sku).toLowerCase().includes(search.toLowerCase())).map(product=><tr key={product.id}>
              <td><strong>{product.name}</strong><small>{product.sku}</small></td><td><span className={'badge '+(product.active?'active':'')}>{product.active?'Activo':'Inactivo'}</span></td>
              <td data-label="Físicas">{format.format(product.physical)}</td><td data-label="Reservadas">{format.format(product.reserved)}</td><td data-label="Disponibles" className="available">{format.format(product.available)}</td>
              <td><button className="text-button" onClick={()=>openProduct(product)} aria-label={'Ver '+product.name}>Ver detalle →</button></td></tr>)}
          </tbody></table></div>
          {!visit&&!loading&&products.length===0&&<p className="empty">Todavía no hay productos. Crea el primero con saldo cero.</p>}
          {!loading&&products.length>0&&!products.some(p=>(p.name+' '+p.sku).toLowerCase().includes(search.toLowerCase()))&&<p className="empty">No hay productos que coincidan.</p>}
          <p className="table-note">Disponible = físico − reservado. Consulta y gestiona retenciones en Reservas.</p>
        </section>}
        {selected&&<>
          <div className="balances" aria-label="Existencias del producto">
            {[['Físicas',selected.physical,'Unidades registradas en el libro'],['Reservadas',selected.reserved,'Unidades retenidas por reservas activas'],['Disponibles',selected.available,'Unidades libres para salida']].map(([label,value,hint])=><section className="balance panel" key={label}><span>{label}</span><strong aria-label={String(label)}>{format.format(Number(value))}</strong><small>{hint}</small></section>)}
          </div>
          <div className="detail-grid">{canWrite&&<section className="panel"><h2>Registrar movimiento</h2><p className="muted">Cada operación conserva su motivo y su autor.</p>
            <form onSubmit={event=>void submitMovement(event)}><fieldset disabled={busy||!!pending||!selected.active}>
              <label>Tipo de movimiento<select aria-label="Tipo de movimiento" value={movementType} onChange={event=>setMovementType(event.target.value as 'IN'|'OUT')}><option value="IN">Entrada</option><option value="OUT">Salida</option></select></label>
              <label>Cantidad<input type="number" min="1" max="1000000" step="1" value={quantity} onChange={event=>setQuantity(event.target.value)} required/></label>
              <label>Motivo<textarea value={reason} onChange={event=>setReason(event.target.value)} maxLength={500} required rows={2}/></label>
              <button disabled={busy||!!pending||!selected.active}>{busy?'Registrando…':'Registrar movimiento'}</button>
            </fieldset></form>{!selected.active&&<p className="message pending">Reactiva el producto para registrar movimientos.</p>}
          </section>}
          <section className="panel history-panel"><div className="panel-heading"><h2>Historial de movimientos</h2><span className="badge">Página {page}</span></div>
            {loading&&<p role="status">Cargando historial…</p>}
            {history?.items.length===0&&<p className="empty">Este producto aún no tiene movimientos.</p>}
            {history&&history.items.length>0&&<div className="table-scroll" tabIndex={visit?0:undefined}><table><thead><tr><th>Movimiento / motivo</th><th>Cantidad</th><th>Actor / fecha</th><th>{visit?'Origen':'Origen / corrección'}</th></tr></thead><tbody>
              {history.items.map(item=><tr key={item.id}><td><strong>{item.type==='IN'?'Entrada':'Salida'}</strong><small>{item.reason}</small></td><td className={item.type==='IN'?'positive':'negative'}>{item.type==='IN'?'+':'−'}{format.format(item.quantity)}</td><td>{item.actor}<small>{new Date(item.createdAt).toLocaleString('es-ES',{timeZoneName:'short'})}</small></td><td><strong>{{MANUAL:'Manual',CONFIRMATION:'Confirmación',COMPENSATION:'Compensación'}[item.origin]}</strong>{visit
                ?item.reservationId&&<small>Reserva {item.reservationId.slice(0,8)}</small>
                :<><small>Movimiento: {item.id}</small>{item.reservationId&&<small>Reserva: {item.reservationId} · Línea: {item.reservationLineId}</small>}</>}{item.originalMovementId&&<small>Original: {item.originalMovementId}</small>}{item.compensationId?<small>Compensado por: {item.compensationId}</small>:canWrite&&item.origin!=='COMPENSATION'&&<button className="text-button" disabled={!selected.active} onClick={()=>setCompensating(item.id)}>Compensar {item.id.slice(0,8)}</button>}</td></tr>)}
            </tbody></table></div>}
            <div className="pagination"><button className="secondary small" disabled={busy||loading||page===1} onClick={()=>setPage(page-1)}>Anterior</button><button className="secondary small" disabled={busy||loading||!history?.hasNext} onClick={()=>setPage(page+1)}>Siguiente</button></div>
          </section></div>
          {canWrite&&<Compensation actorId={user.id} productId={selected.id} movementId={compensating} onDone={async id=>{await refresh(id);setCompensating(null);}}/>}
          {canWrite&&<section className="panel"><h2>Datos del catálogo</h2><form className="catalog-form" key={selected.id+selected.name+selected.active} onSubmit={event=>void saveProduct(event,selected)}>
            <label>Nombre del producto<input name="name" defaultValue={selected.name} maxLength={160} required/></label>
            <label className="checkbox"><input type="checkbox" name="active" defaultChecked={selected.active}/> Producto activo</label>
            <label>Motivo del cambio<input name="catalogReason" required maxLength={500}/></label><button className="secondary" disabled={busy}>Guardar catálogo</button>
          </form><p className="footnote">El SKU se conserva. La desactivación exige cero existencias y cero reservas.</p></section>}
        </>}
        <footer>Inventario y reservas · Libro trazable · Todas las existencias se consultan en el servidor</footer>
      </>}
      </main>
    </div>
  </div>;
}
