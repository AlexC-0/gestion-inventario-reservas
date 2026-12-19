import { spawn,execFileSync } from 'node:child_process';
import { existsSync,readFileSync,writeFileSync,openSync,closeSync,mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
const requested=process.argv[2]??'status';
const demo=['start-demo','stop-demo'].includes(requested);
const command=demo?requested.slice(0,-5):requested;
const root=resolve('.'),entry=resolve(demo?'apps/api/dist/visitors/server.js':'apps/api/dist/server.js');
const env=resolve(demo?'.local/visitors/demo.env':'.env');
const marker=resolve(demo?'.local/visitors/process.json':'.local/api-process.json');
const project=demo?'inventory-demo':'P12';
const origin=demo?'http://127.0.0.1:3100':'http://127.0.0.1:3000';
if(demo&&process.platform!=='win32')throw new Error('En este sistema utiliza npm run demo:start en primer plano.');
mkdirSync('.local',{recursive:true});
function previous(){
  if(!existsSync(marker))return null;
  const record=JSON.parse(readFileSync(marker,'utf8'));
  if(record.project!==project||record.root!==root||record.entry!==entry||!Number.isInteger(record.pid)||record.pid<=0)throw new Error('Registro de proceso no reconocido');
  try{
    const line=execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command','(Get-CimInstance Win32_Process -Filter "ProcessId='+record.pid+'").CommandLine'],{encoding:'utf8',windowsHide:true}).trim();
    if(!line)return null;
    if(!line.includes(entry)||!line.includes(env)||(demo&&line.replaceAll('"','')!==[process.execPath,'--env-file='+env,entry].join(' ')))
      throw new Error('PID ocupado por un proceso diferente; se conserva');
    return record;
  }catch(error){if(demo||error.message.includes('PID ocupado'))throw error;return null;}
}
async function stop(){
  const record=previous();if(!record)return;
  process.kill(record.pid);
  for(let i=0;i<100;i++){try{process.kill(record.pid,0);}catch{return;}await delay(30);}
  throw new Error('El proceso propio no terminó');
}
async function start(){
  if(previous())throw new Error('La API de inventario registrada ya está activa');
  if(demo){
    if(!existsSync(env)||!existsSync(entry))throw new Error('Falta configurar o compilar la demostración.');
    const active=await fetch(origin+'/api/health',{signal:AbortSignal.timeout(1000)}).catch(()=>null);
    if(active)throw new Error('Puerto de demostración ocupado. Se conserva el proceso existente.');
  }
  const log=openSync(resolve(demo?'.local/visitors/api.log':'.local/api.log'),'a');
  const child=spawn(process.execPath,['--env-file='+env,entry],{cwd:root,windowsHide:true,detached:true,stdio:['ignore',log,log]});
  closeSync(log);
  if(!child.pid)throw new Error('No se pudo crear proceso API');
  writeFileSync(marker,JSON.stringify({project,root,entry,pid:child.pid},null,2));
  child.unref();
  for(let i=0;i<100;i++){
    if(demo&&child.exitCode!==null)break;
    try {
      const response=await fetch(origin+'/api/health',{signal:AbortSignal.timeout(500)});
      if(response.ok&&(!demo||(await response.json()).mode==='demo')){
        console.log('Inventario y reservas preparada en '+(demo?origin:'http://localhost:3000'));
        return;
      }
    }catch { /* La condición de preparación se vuelve a consultar con límite. */ }
    await delay(50);
  }
  throw new Error('API no preparada. Consulta '+(demo?'.local/visitors/api.log':'.local/api.log'));
}
if(command==='start')await start();
else if(command==='stop')await stop();
else if(command==='restart'){await stop();await start();}
else if(command==='status')console.log(previous()?'API de inventario registrada activa':'API de inventario sin proceso registrado activo');
else throw new Error('Comando permitido: start, stop, restart o status');
