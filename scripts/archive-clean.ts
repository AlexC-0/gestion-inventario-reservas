import pg from 'pg';
import { mkdir,readFile,writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { resolve,join } from 'node:path';
import { required } from '../apps/api/src/config.js';
import { inspectUrl } from './migration.js';
const requested=process.argv.find(arg=>arg.startsWith('--archive='))?.slice(10);
if(!requested||!/^p12_clean_archive_[0-9]{14}$/.test(requested))throw new Error('Indica --archive=p12_clean_archive_AAAAMMDDhhmmss; no hay retirada implícita.');
const root=resolve('.'),data=resolve('.local/pgdata'),bin=resolve('.local/postgres-core-18.7/pgsql/bin');
const marker=JSON.parse(await readFile('.local/postgres-p12.json','utf8')) as {project:string;data:string;root:string;port:number};
if(marker.project!=='P12'||resolve(marker.data)!==data||resolve(marker.root)!==resolve('.local')||marker.port!==55432)throw new Error('Marcador de clúster incorrecto');
inspectUrl(required('CLEAN_MIGRATION_DATABASE_URL'),'p12_clean');
const admin=new pg.Client({host:'127.0.0.1',port:55432,user:'p12_bootstrap',password:required('P12_BOOTSTRAP_PASSWORD'),database:'postgres'});
const original=new pg.Client({connectionString:required('CLEAN_MIGRATION_DATABASE_URL')});
const folder=resolve('.local/evidence/installation/archive/'+requested);
const sha=(bytes:Buffer|string)=>createHash('sha256').update(bytes).digest('hex');
async function snapshot(client:pg.Client){
 const result:Record<string,{count:number;sha256:string}>={};
 const tables=(await client.query("SELECT schemaname,tablename FROM pg_tables WHERE schemaname IN ('p12','public') ORDER BY schemaname,tablename")).rows;
 for(const {schemaname,tablename} of tables){
  if(!['p12','public'].includes(schemaname)||!/^[a-z_]+$/.test(tablename))throw new Error('Objeto inesperado');
  const rows=(await client.query('SELECT to_jsonb(t) AS row FROM '+schemaname+'.'+tablename+' t ORDER BY to_jsonb(t)::text')).rows;
  result[schemaname+'.'+tablename]={count:rows.length,sha256:sha(JSON.stringify(rows))};
 }
 return result;
}
let originalClosed=false;
await admin.connect();await original.connect();
try{
 const server=(await admin.query("SELECT current_user,inet_server_port() AS port,current_setting('data_directory') AS data")).rows[0];
 if(server.current_user!=='p12_bootstrap'||server.port!==55432||resolve(server.data)!==data)throw new Error('Servidor ajeno al clúster de inventario');
 const database=(await admin.query("SELECT oid,pg_get_userbyid(datdba) AS owner FROM pg_database WHERE datname='p12_clean'")).rows[0];
 if(!database||database.owner!=='p12_migrator')throw new Error('Propietario de p12_clean incorrecto');
 const identity=(await original.query('SELECT current_database() AS database,project,database_name,purpose FROM p12.resource_identity')).rows;
 if(identity.length!==1||identity[0].database!=='p12_clean'||identity[0].project!=='P12'||identity[0].database_name!=='p12_clean'||identity[0].purpose!=='clean')throw new Error('Ensayo anterior no reconocido');
 if((await admin.query('SELECT 1 FROM pg_database WHERE datname=$1',[requested])).rowCount)throw new Error('El archivo ya existe; no se sustituye');
 const others=await admin.query("SELECT pid FROM pg_stat_activity WHERE datname='p12_clean' AND pid<>$1",[(await original.query('SELECT pg_backend_pid() AS pid')).rows[0].pid]);
 if(others.rowCount)throw new Error('p12_clean tiene otras sesiones; no se desconectan ni se modifica');
 const before=await snapshot(original);
 await mkdir(folder,{recursive:true});
 const dump=join(folder,'p12_clean.dump');
 const toolEnv={...process.env,PGPASSWORD:decodeURIComponent(new URL(required('CLEAN_MIGRATION_DATABASE_URL')).password)};
 const dumped=spawnSync(join(bin,'pg_dump.exe'),['-h','127.0.0.1','-p','55432','-U','p12_migrator','-d','p12_clean','-Fc','-f',dump],{env:toolEnv,windowsHide:true,stdio:'pipe'});
 if(dumped.status!==0)throw new Error('El respaldo falló; se conserva p12_clean');
 const toc=spawnSync(join(bin,'pg_restore.exe'),['--list',dump],{windowsHide:true,encoding:'utf8'});
 if(toc.status!==0||!toc.stdout.includes('TABLE p12'))throw new Error('El respaldo no tiene un catálogo legible');
 await writeFile(join(folder,'contents.txt'),toc.stdout);
 await original.end();originalClosed=true;
 // Se conserva el mismo OID y contenido; solo se archiva el nombre del ensayo propio.
 await admin.query('ALTER DATABASE p12_clean RENAME TO '+requested);
 const archivedUrl=new URL(required('CLEAN_MIGRATION_DATABASE_URL'));archivedUrl.pathname='/'+requested;
 const archived=new pg.Client({connectionString:archivedUrl.href});await archived.connect();
 let after;
 try{after=await snapshot(archived);}finally{await archived.end();}
 if(JSON.stringify(before)!==JSON.stringify(after))throw new Error('Contenido archivado distinto; no se crea base nueva');
 const archivedIdentity=(await admin.query('SELECT oid,pg_get_userbyid(datdba) AS owner FROM pg_database WHERE datname=$1',[requested])).rows[0];
 if(archivedIdentity.oid!==database.oid||archivedIdentity.owner!==database.owner)throw new Error('Identidad del archivo distinta');
 await admin.query('CREATE DATABASE p12_clean OWNER p12_migrator TEMPLATE template0 ENCODING \'UTF8\'');
 await admin.query('REVOKE ALL ON DATABASE p12_clean FROM PUBLIC');
 await admin.query('GRANT CONNECT ON DATABASE p12_clean TO p12_migrator,p12_runtime');
 const evidence={source:'p12_clean',archived:requested,sameDatabaseOid:true,owner:'p12_migrator',contentUnchanged:true,before,after,backup:{path:dump.slice(root.length+1).replaceAll('\\','/'),sha256:sha(await readFile(dump)),catalogReadable:true,restoreExecuted:false},newDatabase:'p12_clean',createdEmpty:true};
 await writeFile(join(folder,'receipt.json'),JSON.stringify(evidence,null,2)+'\n');
 console.log('Ensayo anterior archivado íntegro como '+requested+'; respaldo privado comprobado por catálogo. p12_clean nueva vacía.');
}finally{if(!originalClosed)await original.end();await admin.end();}
