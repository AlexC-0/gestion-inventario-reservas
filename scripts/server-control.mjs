import { spawn,execFileSync } from 'node:child_process';
import { existsSync,readFileSync,writeFileSync,openSync,closeSync,mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
const root=resolve('.'),entry=resolve('apps/api/dist/server.js'),env=resolve('.env'),marker=resolve('.local/api-process.json');
const command=process.argv[2]??'status';
mkdirSync('.local',{recursive:true});
function previous(){
  if(!existsSync(marker))return null;
  const record=JSON.parse(readFileSync(marker,'utf8'));
  if(record.project!=='P12'||record.root!==root||record.entry!==entry||!Number.isInteger(record.pid))throw new Error('Registro de proceso no reconocido');
  try{
    const line=execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command','(Get-CimInstance Win32_Process -Filter "ProcessId='+record.pid+'").CommandLine'],{encoding:'utf8',windowsHide:true}).trim();
    if(!line)return null;
    if(!line.includes(entry)||!line.includes(env))throw new Error('PID ocupado por un proceso diferente; se conserva');
    return record;
  }catch(error){if(error.message.includes('PID ocupado'))throw error;return null;}
}
async function stop(){
  const record=previous();if(!record)return;
  process.kill(record.pid);
  for(let i=0;i<100;i++){try{process.kill(record.pid,0);}catch{return;}await delay(30);}
  throw new Error('El proceso propio no terminó');
}
async function start(){
  if(previous())throw new Error('La API de inventario registrada ya está activa');
  const log=openSync(resolve('.local/api.log'),'a');
  const child=spawn(process.execPath,['--env-file='+env,entry],{cwd:root,windowsHide:true,detached:true,stdio:['ignore',log,log]});
  closeSync(log);
  if(!child.pid)throw new Error('No se pudo crear proceso API');
  writeFileSync(marker,JSON.stringify({project:'P12',root,entry,pid:child.pid},null,2));
  child.unref();
  for(let i=0;i<100;i++){
    try {const response=await fetch('http://127.0.0.1:3000/api/health',{signal:AbortSignal.timeout(500)});if(response.ok){console.log('Inventario y reservas preparada en http://localhost:3000');return;}}catch { /* La condición de preparación se vuelve a consultar con límite. */ }
    await delay(50);
  }
  throw new Error('API no preparada; consultar .local/api.log');
}
if(command==='start')await start();
else if(command==='stop')await stop();
else if(command==='restart'){await stop();await start();}
else if(command==='status')console.log(previous()?'API de inventario registrada activa':'API de inventario sin proceso registrado activo');
else throw new Error('Comando permitido: start, stop, restart o status');
