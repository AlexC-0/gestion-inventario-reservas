import { isDeepStrictEqual } from 'node:util';
import { mkdir,writeFile,readFile } from 'node:fs/promises';
import { createHash,randomUUID } from 'node:crypto';
import { spawn,type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { resolve } from 'node:path';
import { createPool } from '../apps/api/src/db.js';
import { required } from '../apps/api/src/config.js';
import { migrate,inspectUrl } from './migration.js';
import { seed } from './seed-data.js';
import { editProduct,recordMovement } from '../apps/api/src/inventory/service.js';
import { verifyRuntimeIdentity } from '../apps/api/src/runtime-identity.js';
import { reconcile,assertReconciled,reconciliationSummary } from '../apps/api/src/reconciliation.js';
const ownerUrl=required('CLEAN_MIGRATION_DATABASE_URL'),runtimeUrl=required('CLEAN_DATABASE_URL');
inspectUrl(ownerUrl,'p12_clean');inspectUrl(runtimeUrl,'p12_clean');
const origin='http://127.0.0.1:3001';
const owner=createPool(ownerUrl),runtime=createPool(runtimeUrl);
let child:ChildProcess|undefined;
let listening=false;
const ensure=(condition:unknown,message:string)=>{if(!condition)throw new Error(message);};
async function start(){
 listening=false;
 child=spawn(process.execPath,[resolve('apps/api/dist/server.js')],{cwd:process.cwd(),windowsHide:true,stdio:['ignore','pipe','pipe'],
  env:{...process.env,DATABASE_URL:runtimeUrl,APP_ORIGIN:origin,DEV_ORIGIN:origin,PORT:'3001',HOST:'127.0.0.1',NODE_ENV:'development'}});
 child.stdout!.on('data',(data:Buffer)=>{if(data.toString('utf8').includes('Inventario y reservas disponible en el puerto 3001'))listening=true;});
 child.stderr!.on('data',()=>{});
 const startupDeadline=Date.now()+30000;
 while(Date.now()<startupDeadline){
  if(child.exitCode!==null)throw new Error('El proceso limpio no ha arrancado; no se usa un servidor anterior.');
  try{const response=await fetch(origin+'/api/health',{signal:AbortSignal.timeout(300)});if(response.ok&&listening)return;}catch{/* Espera acotada al proceso propio. */}
  await delay(50);
 }
 throw new Error('Arranque limpio agotó su plazo.');
}
async function stop(){
 if(child&&child.exitCode===null){const exited=once(child,'exit');child.kill();await exited;}
 child=undefined;
}
async function login(username:string,key:string){
 const response=await fetch(origin+'/api/login',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({username,password:required(key)})});
 ensure(response.status===200,'Login limpio rechazado');
 const cookie=response.headers.get('set-cookie')!.split(';')[0]!;
 const session=await (await fetch(origin+'/api/session',{headers:{cookie}})).json() as {csrfToken:string};
 return {cookie,csrf:session.csrfToken};
}
type Session=Awaited<ReturnType<typeof login>>;
async function post(path:string,body:unknown,session:Session,key=randomUUID()):Promise<Record<string,unknown>>{
 const response=await fetch(origin+'/api'+path,{method:'POST',headers:{origin,cookie:session.cookie,'x-csrf-token':session.csrf,'content-type':'application/json','idempotency-key':key},body:JSON.stringify(body)});
 ensure(response.ok,'Operación limpia rechazada: '+response.status);
 return response.json() as Promise<Record<string,unknown>>;
}
async function snapshot(){
 const output:Record<string,{count:number;sha256:string}>={};
 const tables=(await owner.query("SELECT tablename FROM pg_tables WHERE schemaname='p12' ORDER BY tablename")).rows;
 for(const {tablename} of tables){
  if(!/^[a-z_]+$/.test(tablename))throw new Error('Tabla no reconocida');
  const rows=(await owner.query('SELECT to_jsonb(t) AS row FROM p12.'+tablename+' t ORDER BY to_jsonb(t)::text')).rows;
  output[tablename]={count:rows.length,sha256:createHash('sha256').update(JSON.stringify(rows)).digest('hex')};
 }
 return output;
}
try{
 const identity=(await owner.query('SELECT current_database() AS database,current_user AS actor,pg_get_userbyid(datdba) AS owner FROM pg_database WHERE datname=current_database()')).rows[0];
 ensure(identity.database==='p12_clean'&&identity.actor==='p12_migrator'&&identity.owner==='p12_migrator','Identidad limpia incorrecta');
 const initial=(await owner.query("SELECT count(*)::int AS n FROM pg_namespace WHERE nspname NOT LIKE 'pg_%' AND nspname<>'information_schema' AND nspname<>'public'")).rows[0].n;
 const initialObjects=(await owner.query("SELECT count(*)::int AS n FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public'")).rows[0].n;
 ensure(initial===0&&initialObjects===0,'p12_clean contiene objetos; se conserva y no se presenta como vacía.');
 // Reserva el puerto antes de mutar la base, sin aceptar un servidor que ya lo ocupe.
 const net=await import('node:net');const probe=net.createServer();await new Promise<void>((ok,fail)=>{probe.once('error',fail);probe.listen(3001,'127.0.0.1',ok);});await new Promise<void>(ok=>probe.close(()=>ok()));
 await migrate(ownerUrl,'p12_clean');await seed(owner,runtime);
 const demo=(await runtime.query('SELECT id,sku,name FROM p12.products ORDER BY sku')).rows;
 ensure(demo.length===2&&demo[0].sku==='ALM-CAJA-001'&&demo[1].sku==='ALM-CUADERNO-001','Catálogo nuevo sin SKU funcionales');
 ensure(demo[0].name==='Caja organizadora'&&demo[1].name==='Cuaderno de almacén','Nombres de almacén incorrectos');
 const actor=(await runtime.query("SELECT id FROM p12.users WHERE username='operaciones'")).rows[0];
 await editProduct(runtime,actor.id,demo[0].id,{name:'Caja de repuestos mantenida por el usuario',active:true,reason:'Personalización ficticia del catálogo'});
 await recordMovement(runtime,actor.id,demo[0].id,randomUUID(),{type:'OUT',quantity:1,reason:'Uso ficticio previo a repetir el seed'});
 const runtimeIdentity=await verifyRuntimeIdentity(runtime);
 await start();
 const htmlResponse=await fetch(origin+'/'),html=Buffer.from(await htmlResponse.arrayBuffer());
 ensure(htmlResponse.ok&&html.equals(await readFile('apps/web/dist/index.html')),'React limpio no corresponde al build');
 ensure(html.toString('utf8').includes('<title>Inventario y reservas</title>'),'Título de aplicación incorrecto');
 const health=await (await fetch(origin+'/api/health')).json() as {status:string;project:string};
 ensure(health.status==='ok'&&health.project==='Inventario y reservas','Sonda pública incorrecta');
 const resources=[];
 for(const match of html.toString('utf8').matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)){
  const response=await fetch(origin+match[1]),bytes=Buffer.from(await response.arrayBuffer());
  ensure(response.ok&&bytes.equals(await readFile('apps/web/dist'+match[1])),'Recurso limpio distinto del build');
  resources.push({url:match[1],sha256:createHash('sha256').update(bytes).digest('hex')});
 }
 const operations=await login('operaciones','DEMO_OPERATIONS_PASSWORD'),sales=await login('comercial','DEMO_SALES_PASSWORD');
 const p=await post('/products',{sku:'CLEAN-V1-'+randomUUID(),name:'Producto ficticio instalación V1',reason:'Ensayo limpio V1'},operations);
 await post('/products/'+p.id+'/movements',{type:'IN',quantity:10,reason:'Entrada ficticia limpia'},operations);
 const r=await post('/reservations',{reason:'Reserva instalación V1',lines:[{productId:p.id,quantity:3}]},sales);
 const key=randomUUID(),body={reason:'Confirmación instalación V1'};
 const first=await post('/reservations/'+r.id+'/confirm',body,sales,key);
 const balance=(await runtime.query('SELECT physical::int,reserved::int,(physical-reserved)::int AS available FROM p12.stock WHERE product_id=$1',[p.id])).rows[0];
 ensure(balance.physical===7&&balance.reserved===0&&balance.available===7,'Saldo limpio inesperado');
 const before=await snapshot();
 await migrate(ownerUrl,'p12_clean');await seed(owner,runtime);
 const after=await snapshot();ensure(JSON.stringify(before)===JSON.stringify(after),'Repetición alteró actividad o credenciales');
 await stop();await start();
 const repeat=await post('/reservations/'+r.id+'/confirm',body,sales,key);ensure(isDeepStrictEqual(first,repeat),'Reinicio no conserva respuesta');
 const outputs=(await runtime.query("SELECT count(*)::int AS n FROM p12.movements WHERE reservation_id=$1 AND origin='CONFIRMATION'",[r.id])).rows[0].n;
 const terminals=(await runtime.query("SELECT count(*)::int AS n FROM p12.reservation_events WHERE reservation_id=$1 AND type='CONFIRMED'",[r.id])).rows[0].n;
 ensure(outputs===1&&terminals===1,'Reinicio duplicó efectos');
 const rows=await reconcile(runtime,await readFile('sql/reconcile.sql','utf8'));assertReconciled(rows);
 const evidence={command:'npm run test:install',date:new Date().toISOString(),database:'p12_clean',origin,serverReinstalled:false,
  initialSchemas:initial,initialPublicObjects:initialObjects,runtimeIdentity,realChildProcess:true,reactServed:resources,
  operation:{productId:p.id,reservationId:r.id,balance,confirmationOutputs:outputs,terminalEvents:terminals},
  demoCatalog:{functionalSkus:true,userChangesPreserved:true},health,applicationTitle:'Inventario y reservas',
  repetition:{allTablesUnchanged:true,before,after},restart:{sameResponse:true,sessionSurvived:true},reconciliation:reconciliationSummary(rows),result:'comprobado'};
 await mkdir('.local/evidence/installation',{recursive:true});
 await writeFile('.local/evidence/installation/clean-install.json',JSON.stringify(evidence,null,2)+'\n');
 console.log('Instalación V1 comprobada: base vacía, proceso HTTP/React real, 10→3→7/0/7, repetición íntegra y reinicio.');
}finally{await stop();await owner.end();await runtime.end();}
