import {TextDecoder} from 'node:util';
import {existsSync} from 'node:fs';
import {execFileSync,spawn} from 'node:child_process';
import {mkdir,readFile,writeFile,access,lstat} from 'node:fs/promises';
import {resolve,relative,join,isAbsolute} from 'node:path';
import {createHash,randomBytes} from 'node:crypto';
const root=resolve('.'),id=new Date().toISOString().replace(/[-:.TZ]/g,'');
const target=resolve('.local/validation/'+id+'/candidate'),parent=resolve('.local/validation');
if(!target.startsWith(parent+'/')&&!target.startsWith(parent+'\\'))throw new Error('Copia fuera del área de validación');
try{await access(target);throw new Error('La copia ya existe');}catch(e){if(e.code!=='ENOENT')throw e;}
const files=[...new Set(execFileSync('git',['ls-files','--cached','--others','--exclude-standard','-z'],{cwd:root,encoding:'utf8'}).split('\0').filter(name=>name&&existsSync(resolve(root,name))))].sort();
const manifest=[];
await mkdir(target,{recursive:true});
for(const name of files){
 const source=resolve(root,name),dest=resolve(target,name);
 if(isAbsolute(name)||relative(root,source).startsWith('..')||!dest.startsWith(target+'\\')&&!dest.startsWith(target+'/'))throw new Error('Ruta fuera del candidato');
 if(name==='.env'||name.startsWith('.local/')||name.startsWith('node_modules/')||name.includes('/dist/')||name.startsWith('.git/'))throw new Error('Recurso excluido presente');
 if(!(await lstat(source)).isFile())throw new Error('Solo se copian archivos propios ordinarios');
 const bytes=await readFile(source);
 new TextDecoder('utf8',{fatal:true}).decode(bytes);if(bytes.includes(0))throw new Error('El candidato contiene un binario no declarado');
 const normalized=Buffer.from(bytes.toString('utf8').replace(/\r\n/g,'\n'),'utf8');
 await mkdir(resolve(dest,'..'),{recursive:true});await writeFile(dest,normalized,{flag:'wx'});
 manifest.push({path:name,rawSha256:createHash('sha256').update(bytes).digest('hex'),lfSha256:createHash('sha256').update(normalized).digest('hex')});
}
const env={...process.env};
for(const name of ['DEMO_OPERATIONS_PASSWORD','DEMO_SALES_PASSWORD','DEMO_ADMIN_PASSWORD'])env[name]=randomBytes(32).toString('base64url');
const npmCli=resolve(process.execPath,'../node_modules/npm/bin/npm-cli.js');
async function run(args,extraEnv={}){
 const child=spawn(process.execPath,args,{cwd:target,env:{...env,...extraEnv},windowsHide:true,stdio:'inherit'});
 await new Promise((ok,fail)=>{child.once('error',fail);child.once('exit',code=>code===0?ok():fail(new Error('Comando de validación falló: '+args[0])));});
}
console.log('Copia completa del candidato: '+files.length+' archivos propios; sin dependencias, builds o configuración privada.');
await run([npmCli,'ci','--no-fund','--no-audit']);
await run([npmCli,'run','build'],{NODE_ENV:'production'});
await run(['--import','tsx','scripts/clean-install.ts']);
const result=JSON.parse(await readFile(join(target,'.local/evidence/installation/clean-install.json'),'utf8'));
await mkdir('.local/evidence/installation',{recursive:true});
await writeFile('.local/evidence/installation/clean-install.json',JSON.stringify(result,null,2)+'\n');
await writeFile('.local/evidence/installation/clean-candidate.json',JSON.stringify({root:target,files:manifest,normalization:'CRLF to LF only; BOM and other bytes preserved',dependenciesCopied:false,buildsCopied:false,privateConfigCopied:false,npmCi:true,build:true,cleanInstall:true},null,2)+'\n');
console.log('Dependencias nuevas, compilación LF e instalación funcional comprobadas; copia y base conservadas.');
