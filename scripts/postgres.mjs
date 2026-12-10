import { existsSync, mkdirSync, openSync, closeSync, readFileSync, writeFileSync, rmSync, createWriteStream } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
const root=resolve('.local'),data=join(root,'pgdata'),distribution=join(root,'postgres-core-18.7');
const marker=join(root,'postgres-p12.json'),command=process.argv[2]??'up';
const bin=join(distribution,'pgsql','bin');
const archive=join(root,'postgresql-18.7-1-windows-x64-binaries.zip');
const url='https://get.enterprisedb.com/postgresql/postgresql-18.7-1-windows-x64-binaries.zip';
const expectedVersion='18.7';
if(process.platform!=='win32')throw new Error('Este arranque portable se limita al entorno Windows identificado.');
mkdirSync(root,{recursive:true});
function run(file,args) {
  const log=openSync(join(root,'portable-command.log'),'a');
  let result;
  try {result=spawnSync(file,args,{windowsHide:true,stdio:['ignore',log,log]});} finally {closeSync(log);}
  if(result.status!==0) throw new Error('Fallo en '+file.split(/[\\/]/).pop()+'; revisa .local. Código '+result.status);
  if(result.stdout)console.log(result.stdout.trim());
}
if(!existsSync(join(bin,'postgres.exe'))||!existsSync(join(distribution,'pgsql/share/postgres.bki'))) {
  if(command!=='up') throw new Error('PostgreSQL portable todavía no está preparado');
  const checksum=await (await fetch(url+'.sha256')).text();
  const expected=checksum.trim().split(/\s+/)[0];
  if(!/^[a-f0-9]{64}$/.test(expected??'')) throw new Error('Checksum oficial inválido');
  if(!existsSync(archive)){
    const response=await fetch(url);
    if(!response.ok||!response.body)throw new Error('No se pudo descargar PostgreSQL oficial');
    await pipeline(Readable.fromWeb(response.body),createWriteStream(archive,{flags:'wx'}));
  }
  const actual=createHash('sha256').update(await readFile(archive)).digest('hex');
  if(actual!==expected)throw new Error('Checksum de distribución no coincide; archivo conservado para diagnóstico');
  run('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',resolve('scripts/extract-postgres.ps1'),'-Archive',archive,'-Destination',distribution]);
  writeFileSync(join(root,'postgres-distribution.json'),JSON.stringify({version:expectedVersion,url,sha256:actual},null,2));
}
if(!existsSync(marker)) {
  if(command!=='up'||existsSync(data))throw new Error('Directorio de datos sin identidad de inventario; no se modifica.');
  const password=process.env.P12_BOOTSTRAP_PASSWORD;
  if(!password||password.length<16)throw new Error('Falta contraseña privada de bootstrap');
  const pwfile=join(root,'bootstrap-password.tmp');
  try {
    writeFileSync(pwfile,password,{flag:'wx'});
    run(join(bin,'initdb.exe'),['-D',data,'-U','p12_bootstrap','--auth=scram-sha-256','--encoding=UTF8','--locale=C','--pwfile='+pwfile]);
  } finally {if(existsSync(pwfile))rmSync(pwfile);}
  writeFileSync(marker,JSON.stringify({project:'P12',data,root,port:55432,version:expectedVersion},null,2),{flag:'wx'});
}
const identity=JSON.parse(readFileSync(marker,'utf8'));
if(identity.project!=='P12'||identity.data!==data||identity.root!==root||identity.port!==55432)
  throw new Error('Identidad del clúster portable no coincide');
const ctl=join(bin,'pg_ctl.exe');
if(command==='up'){
  const status=spawnSync(ctl,['status','-D',data],{windowsHide:true});
  if(status.status!==0)run(ctl,['start','-D',data,'-l',join(root,'postgres.log'),'-o','-h 127.0.0.1 -p 55432','-w']);
  console.log('PostgreSQL de inventario disponible exclusivamente en 127.0.0.1:55432.');
}else if(command==='stop')run(ctl,['stop','-D',data,'-m','fast','-w']);
else if(command==='status')run(ctl,['status','-D',data]);
else throw new Error('Comando permitido: up, stop o status');
