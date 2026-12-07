import { useEffect,useState,type FormEvent } from 'react';
import { api,ApiError } from './api';
import type { User } from './types';
type Account=User&{username:string;active:boolean;createdAt:string};
type Profile={displayName:string;role:User['role'];active:boolean};
type Audit={id:string;action:string;actor:string;createdAt:string;before:Profile|null;after:Profile|null};
const roles={OPERATIONS:'Operaciones',SALES:'Comercial',ADMIN:'Administración'};
const profileText=(value:Profile|null)=>value?[value.displayName,roles[value.role],value.active?'Activa':'Inactiva'].join(' · '):'—';
const errorText=(error:unknown)=>error instanceof ApiError?error.message+' ['+error.code+']':'No se confirmó la respuesta. Consulta los usuarios y su auditoría antes de repetir el cambio.';
export function Users({onRevoked}:{onRevoked:()=>void}){
 const [items,setItems]=useState<Account[]>([]),[page,setPage]=useState(1),[hasNext,setHasNext]=useState(false);
 const [selected,setSelected]=useState<Account|null>(null),[audit,setAudit]=useState<Audit[]>([]),[auditPage,setAuditPage]=useState(1),[auditNext,setAuditNext]=useState(false);
 const [loading,setLoading]=useState(false),[creating,setCreating]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 async function load(){setLoading(true);try{const data=await api<{items:Account[];hasNext:boolean}>('/users?page='+page);setItems(data.items);setHasNext(data.hasNext);}finally{setLoading(false);}}
 useEffect(()=>{void load().catch(e=>setError(errorText(e)));},[page]);
 useEffect(()=>{
  if(!selected)return;
  let cancelled=false;
  void api<{items:Audit[];hasNext:boolean}>('/users/'+selected.id+'/audit?page='+auditPage)
   .then(data=>{if(!cancelled){setAudit(data.items);setAuditNext(data.hasNext);}}).catch(e=>{if(!cancelled)setError(errorText(e));});
  return()=>{cancelled=true;};
 },[selected,auditPage]);
 async function save(event:FormEvent<HTMLFormElement>,action:'create'|'profile'|'password'){
  event.preventDefault();const form=event.currentTarget,data=new FormData(form);
  // El secreto se retira del control antes de la primera espera y nunca se persiste.
  const passwordInput=form.elements.namedItem('password');if(passwordInput instanceof HTMLInputElement)passwordInput.value='';
  const body=action==='password'?{password:data.get('password')}:{
   displayName:data.get('displayName'),role:data.get('role'),active:data.get('active')==='on',
   ...(action==='create'?{username:data.get('username'),password:data.get('password')}:{})
  };
  setBusy(true);setError('');setNotice('');
  try{
   const result=await api<{user?:Account;sessionRevoked:boolean}>(action==='create'?'/users':'/users/'+selected!.id+(action==='password'?'/password':''),action==='profile'?'PATCH':'POST',body);
   if(result.sessionRevoked){onRevoked();return;}
   if(result.user){setSelected(result.user);setAuditPage(1);setCreating(false);}else if(selected)setSelected({...selected});
   await load();setNotice(action==='password'?'Contraseña restablecida. Todas las sesiones de la cuenta han sido revocadas.':'Usuario guardado. Los cambios de rol o activación revocan sus sesiones.');
  }catch(e){setError(errorText(e));}finally{setBusy(false);}
 }
 function profileFields(account?:Account){return <>
  <label>Nombre visible<input name="displayName" defaultValue={account?.displayName??''} required maxLength={120}/></label>
  <label>Rol<select name="role" defaultValue={account?.role??'SALES'}>{Object.entries(roles).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
  <label className="checkbox"><input type="checkbox" name="active" defaultChecked={account?.active??true}/> Cuenta activa</label>
 </>;}
 return <>
  <div className="eyebrow">ADMINISTRACIÓN / ACCESOS</div><div className="page-heading"><div><h1>Usuarios y accesos</h1><p className="muted">Cada cambio conserva su auditoría. Siempre debe quedar un administrador activo.</p></div><button disabled={busy} onClick={()=>{setCreating(!creating);setSelected(null);}}>+ Nuevo usuario</button></div>
  {error&&<div role="alert" className="message error">{error}</div>}{notice&&<div role="status" className="message success">{notice}</div>}
  {creating&&<section className="panel"><h2>Crear usuario</h2><form onSubmit={e=>void save(e,'create')}><fieldset disabled={busy}>
   <label>Nombre de usuario<input name="username" required minLength={3} maxLength={80} pattern="[a-zA-Z0-9][a-zA-Z0-9._-]{2,79}" autoComplete="off"/></label>
   {profileFields()}<label>Contraseña inicial<input name="password" type="password" autoComplete="new-password" minLength={16} maxLength={256} required/></label>
   <p className="footnote">Entre 16 y 256 caracteres. Comunica la contraseña por el medio acordado para esta demostración.</p><button>Crear usuario</button>
  </fieldset></form></section>}
  <section className="panel"><h2>Directorio</h2>{loading&&<p role="status">Cargando usuarios…</p>}{!loading&&items.length===0&&<p className="empty">No hay usuarios en esta página.</p>}<div className="table-scroll"><table><thead><tr><th>Usuario</th><th>Rol</th><th>Estado</th><th>Acceso</th></tr></thead><tbody>
   {items.map(item=><tr key={item.id}><td><strong>{item.displayName}</strong><small>{item.username}</small></td><td>{roles[item.role]}</td><td>{item.active?'Activo':'Inactivo'}</td><td><button className="text-button" onClick={()=>{setSelected(item);setCreating(false);setAuditPage(1);setError('');}}>Gestionar {item.username}</button></td></tr>)}
  </tbody></table></div><div className="pagination"><button className="secondary" disabled={busy||page===1} onClick={()=>setPage(page-1)}>Página anterior</button><span>Página {page}</span><button className="secondary" disabled={busy||!hasNext} onClick={()=>setPage(page+1)}>Página siguiente</button></div></section>
  {selected&&<>
   <section className="panel"><h2>Gestionar {selected.username}</h2><p className="footnote">El nombre de usuario es permanente. Cambiar rol o activación cierra todas las sesiones de esta cuenta.</p>
    <form key={selected.id+selected.role+selected.active+selected.displayName} onSubmit={e=>void save(e,'profile')}><fieldset disabled={busy}>{profileFields(selected)}<button>Guardar acceso</button></fieldset></form>
   </section>
   <section className="panel"><h2>Restablecer contraseña</h2><form onSubmit={e=>void save(e,'password')}><fieldset disabled={busy}><label>Nueva contraseña<input name="password" type="password" autoComplete="new-password" minLength={16} maxLength={256} required/></label><button>Restablecer y revocar sesiones</button></fieldset></form></section>
   <section className="panel"><h2>Auditoría de accesos</h2><div className="table-scroll"><table><thead><tr><th>Acción</th><th>Actor / fecha</th><th>Antes</th><th>Después</th></tr></thead><tbody>
    {audit.map(item=><tr key={item.id}><td>{{CREATED:'Alta',UPDATED:'Cambio de perfil',PASSWORD_RESET:'Restablecimiento de contraseña'}[item.action]??item.action}</td><td>{item.actor}<small>{new Date(item.createdAt).toLocaleString('es-ES')}</small></td><td>{profileText(item.before)}</td><td>{profileText(item.after)}</td></tr>)}
   </tbody></table></div><div className="pagination"><button className="secondary" disabled={auditPage===1||busy} onClick={()=>setAuditPage(auditPage-1)}>Auditoría anterior</button><span>Página {auditPage}</span><button className="secondary" disabled={!auditNext||busy} onClick={()=>setAuditPage(auditPage+1)}>Auditoría siguiente</button></div></section>
  </>}
 </>;
}
