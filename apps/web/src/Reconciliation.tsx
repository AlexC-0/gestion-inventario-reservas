import { useEffect,useState } from 'react';
import { api,ApiError } from './api';
type Report={summary:{products:number;differences:number;reconciled:boolean};balances:{product_id:string;sku:string;physical:string;reserved:string;available:string;reconciled:boolean}[];
 differences:{kind:string;code?:string;reference?:string;sku:string;message?:string}[]};
export function Reconciliation(){
 const [report,setReport]=useState<Report|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function load(){setBusy(true);setError('');try{setReport(await api<Report>('/reconciliation'));}catch(e){setError(e instanceof ApiError?e.message:'No se pudo consultar la conciliación.');}finally{setBusy(false);}}
 useEffect(()=>{void load();},[]);
 return <><div className="eyebrow">INVENTARIO / CONSISTENCIA</div><div className="page-heading"><div><h1>Conciliación</h1><p className="muted">Compara existencias, movimientos, reservas y trazas en una misma consulta.</p></div><button disabled={busy} onClick={()=>void load()}>Actualizar conciliación</button></div>
  {error&&<div role="alert" className="message error">{error}</div>}{busy&&<p role="status">Comprobando consistencia…</p>}
  {report&&<><div role="status" className={'message '+(report.summary.reconciled?'success':'error')}><strong>{report.summary.reconciled?'Sin diferencias':'Se han detectado diferencias'}</strong><p>{report.summary.products} productos · {report.summary.differences} diferencias. La consulta no modifica datos.</p></div>
   {report.differences.length>0&&<section className="panel"><h2>Diferencias que requieren revisión</h2><ul>{report.differences.map((item,i)=><li key={i}>{item.sku}: {item.message??'El saldo no corresponde al libro o a las reservas activas.'} {item.reference&&<small>Referencia: {item.reference}</small>}</li>)}</ul></section>}
   <section className="panel"><h2>Existencias conciliadas</h2><div className="table-scroll"><table><thead><tr><th>SKU</th><th>Físicas</th><th>Reservadas</th><th>Disponibles</th><th>Resultado</th></tr></thead><tbody>{report.balances.map(item=><tr key={item.product_id}><td>{item.sku}</td><td>{item.physical}</td><td>{item.reserved}</td><td>{item.available}</td><td>{item.reconciled?'Coincide':'Revisar'}</td></tr>)}</tbody></table></div></section>
  </>}
 </>;
}
