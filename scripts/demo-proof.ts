import { mkdir,readFile,writeFile } from 'node:fs/promises';
import { createPool } from '../apps/api/src/db.js';
import { required } from '../apps/api/src/config.js';
import { inspectUrl } from './migration.js';
import { reconcile,assertReconciled,reconciliationSummary } from '../apps/api/src/reconciliation.js';
const phase=process.argv[2]??'prepare',run=process.argv.find(arg=>arg.startsWith('--run='))?.slice(6);
if(run&&!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/.test(run))throw new Error('Identificador de demostración inválido');
const folder='.local/evidence/demonstration'+(run?'/demos/'+run:''),file=folder+'/demo.json';
if(phase==='prepare'){
 const stamp=Date.now().toString();
 const data={stamp,skuA:'V1-A-'+stamp,skuB:'V1-B-'+stamp,nameA:'Demo V1 A '+stamp,nameB:'Demo V1 B '+stamp,
  username:'v1-demo-'+stamp,reservationReason:'Demostración V1 '+stamp,cancelReason:'Cancelación V1 '+stamp};
 await mkdir(folder,{recursive:true});await writeFile(file,JSON.stringify(data,null,2)+'\n',{flag:'wx'});
 console.log(JSON.stringify(data));
}else{
 const f=JSON.parse(await readFile(file,'utf8')) as Record<string,string>;
 const raw=required('DATABASE_URL');inspectUrl(raw,'p12_dev');const pool=createPool(raw,'p12-demo-final');
 const ensure=(condition:unknown,message:string)=>{if(!condition)throw new Error(message);};
 try{
  const products=(await pool.query('SELECT p.id,p.sku,s.physical::int,s.reserved::int,(s.physical-s.reserved)::int AS available FROM p12.products p JOIN p12.stock s ON s.product_id=p.id WHERE sku=ANY($1::text[]) ORDER BY sku',[[f.skuA,f.skuB]])).rows;
  ensure(products.length===2,'Faltan productos creados desde React');
  const a=products[0]!,b=products[1]!;
  const main=(await pool.query('SELECT id,status FROM p12.reservations WHERE reason=$1',[f.reservationReason])).rows;
  const cancellations=(await pool.query('SELECT id,status FROM p12.reservations WHERE reason=$1',[f.cancelReason])).rows;
  const movements=(await pool.query('SELECT id,product_id,type,quantity,delta,origin,reservation_id,reservation_line_id,original_movement_id FROM p12.movements WHERE product_id=ANY($1::uuid[]) ORDER BY created_at,id',[[a.id,b.id]])).rows;
  const events=main[0]?(await pool.query('SELECT type,actor_id,reason FROM p12.reservation_events WHERE reservation_id=$1 ORDER BY created_at',[main[0].id])).rows:[];
  let expected:number[];switch(phase){
   case 'entries':expected=[10,0,10,8,0,8];ensure(movements.length===2,'Entradas duplicadas');break;
   case 'reserved':expected=[10,3,7,8,2,6];ensure(main.length===1&&main[0].status==='ACTIVE','Reserva no activa');break;
   case 'confirmed':case 'cancelled':expected=[7,0,7,6,0,6];ensure(main[0]?.status==='CONFIRMED'&&movements.length===4,'Confirmación incorrecta');break;
   case 'cancel-reserved':expected=[7,2,5,6,0,6];ensure(cancellations[0]?.status==='ACTIVE','Segunda reserva no activa');break;
   case 'compensated':case 'access-before':case 'access-after':case 'new-role':case 'final':expected=[10,0,10,6,0,6];ensure(main[0]?.status==='CONFIRMED'&&movements.length===5,'Compensación o reserva incorrecta');break;
   default:throw new Error('Fase de demostración no reconocida');
  }
  ensure(JSON.stringify([a.physical,a.reserved,a.available,b.physical,b.reserved,b.available])===JSON.stringify(expected),'Saldos de demostración incorrectos');
  if(['cancelled','compensated','access-before','access-after','new-role','final'].includes(phase))ensure(cancellations.length===1&&cancellations[0].status==='CANCELLED','Cancelación incorrecta');
  const outputs=movements.filter(m=>m.origin==='CONFIRMATION');
  if(main[0]?.status==='CONFIRMED')ensure(outputs.length===2&&events.filter(e=>e.type==='CONFIRMED').length===1,'Trazas de confirmación duplicadas');
  const user=(await pool.query('SELECT id,username,role,active FROM p12.users WHERE username=$1',[f.username])).rows[0];
  const sessions=user?(await pool.query('SELECT count(*)::int AS n FROM p12.sessions WHERE user_id=$1',[user.id])).rows[0].n:0;
  if(phase==='access-before')ensure(user?.role==='ADMIN'&&sessions===1,'Falta sesión administrativa ficticia');
  if(phase==='access-after')ensure(user?.role==='SALES'&&sessions===0,'No se acredita revocación');
  if(phase==='new-role')ensure(user?.role==='SALES'&&sessions===1,'No se aplica rol nuevo');
  const audit=user?(await pool.query('SELECT action,before_data,after_data FROM p12.access_audit WHERE user_id=$1 ORDER BY created_at',[user.id])).rows:[];
  const report=await reconcile(pool,await readFile('sql/reconcile.sql','utf8'));assertReconciled(report);
  const proof={phase,database:'p12_dev',products,main,cancellations,movements,events,user,sessions,audit,reconciliation:reconciliationSummary(report),result:'comprobado'};
  await writeFile(folder+'/demo-'+phase+'.json',JSON.stringify(proof,null,2)+'\n');
  console.log(JSON.stringify({phase,balances:expected,movements:movements.length,main:main[0]?.status,userRole:user?.role,sessions,result:'comprobado'}));
 }finally{await pool.end();}
}
