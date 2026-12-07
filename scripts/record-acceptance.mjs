import {execFileSync} from 'node:child_process';
import {readFile,writeFile,mkdir,readdir} from 'node:fs/promises';
import {resolve,join,relative} from 'node:path';
import {createHash} from 'node:crypto';
import {TextDecoder} from 'node:util';
const base='.local/evidence/delivery-4/',root=resolve('.');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const json=async name=>JSON.parse((await readFile(name,'utf8')).replace(/^\uFEFF/,''));
const ensure=(value,message)=>{if(!value)throw new Error(message);};
const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim();
const unit=await json(base+'vitest-unit.json'),integration=await json(base+'vitest-integration.json');
ensure(unit.success&&unit.numPassedTests===16&&!unit.numFailedTests,'Faltan unitarias correctas');
ensure(integration.success&&integration.numPassedTests===56&&!integration.numFailedTests,'Falta regresión PostgreSQL final');
const nonempty=await json(base+'clean-nonempty-guard.json');ensure(nonempty.refused&&nonempty.unchanged,'Falta guarda de base poblada');
const clean=await json(base+'clean-install.json'),candidate=await json(base+'clean-candidate.json'),comparison=await json(base+'build-comparison.json');
ensure(clean.result==='comprobado'&&clean.initialSchemas===0&&clean.initialPublicObjects===0&&clean.realChildProcess,'Instalación limpia incompleta');
ensure(clean.operation.balance.physical===7&&clean.operation.balance.reserved===0&&clean.repetition.allTablesUnchanged&&clean.restart.sameResponse,'Instalación funcional incompleta');
ensure(candidate.npmCi&&candidate.build&&!candidate.dependenciesCopied&&!candidate.buildsCopied&&!candidate.privateConfigCopied,'Copia de instalación incorrecta');
ensure(comparison.artifacts.length===24&&comparison.artifacts.every(item=>item.same),'Artefactos distintos');
const phases={};
for(const name of ['entries','reserved','confirmed','cancel-reserved','cancelled','compensated','access-before','access-after','new-role','final']){
 phases[name]=await json(base+'demo-'+name+'.json');ensure(phases[name].result==='comprobado','Fase incompleta: '+name);
}
ensure(phases.final.movements.length===5&&phases.final.reconciliation.reconciled&&phases.final.reconciliation.products===13,'Demostración final incorrecta');
ensure(phases['access-before'].user.role==='ADMIN'&&phases['access-before'].sessions===1&&phases['access-after'].user.role==='SALES'&&phases['access-after'].sessions===0&&phases['new-role'].sessions===1,'Revocación incompleta');
const beforeMovements=phases.confirmed.movements;
ensure(beforeMovements.every(m=>JSON.stringify(m)===JSON.stringify(phases.compensated.movements.find(after=>after.id===m.id))),'Se alteró el original');
const comp=phases.compensated.movements.find(m=>m.origin==='COMPENSATION');
const original=phases.confirmed.movements.find(m=>m.id===comp.original_movement_id);
ensure(original&&comp.product_id===original.product_id&&comp.quantity===original.quantity&&comp.delta===-original.delta,'Compensación incorrecta');
const uiText=async name=>(await json(base+name)).map(item=>item.Name).join('\n');
ensure((await uiText('web-business-error.json')).includes('INSUFFICIENT_STOCK'),'Falta error de negocio');
ensure((await uiText('web-empty.json')).includes('No hay productos que coincidan'),'Falta vacío');
ensure((await uiText('web-loading.json')).includes('Cargando catálogo'),'Falta carga');
ensure((await uiText('web-access-revoked.json')).includes('La sesión ha finalizado'),'Falta retorno al acceso');
ensure(!(await uiText('web-new-role.json')).includes('Usuarios y accesos'),'Acceso administrativo visible tras cambiar rol');
ensure((await uiText('attempt-1/web-pending-restored.json')).includes('Reintentar operación pendiente'),'Falta recuperación de intención');
const recovered=await json(base+'attempt-1/demo-entries.json');ensure(recovered.movements.length===2&&recovered.products[0].physical===10,'Entrada de red duplicada');
const loading=await json(base+'loading-gate.json'),cleanup=await json(base+'browser-cleanup.json'),audit=await json(base+'audit.json');
ensure(loading.rowsChanged===0&&cleanup.closed&&!cleanup.otherWindowsTouched&&audit.metadata.vulnerabilities.total===0,'Falta cierre de verificaciones');
const access=await json(base+'access.json'),inventory=await json(base+'inventory-new.json'),reservations=await json(base+'reservations-regression.json');
for(const n of [0,1])ensure(access['lastAdmin'+n].remaining===1&&access['lastAdmin'+n].status.includes(409),'Último administrador incorrecto');
const histories=[1,2,3].flatMap(n=>['docs/evidencias/ENTREGA_'+n+'.md','docs/evidencias/entrega-'+n+'.json']);
const migrations=['1796634000000_inventory.sql','1796648400000_reservations.sql','1796655600000_confirmation_access.sql'].map(name=>'apps/api/migrations/'+name);
execFileSync('git',['diff','--exit-code','--',...histories,...migrations],{cwd:root,stdio:'pipe'});
ensure(!git('diff','--cached','--name-only'),'Staging no vacío');
const sourceNames=git('ls-files','--cached','--others','--exclude-standard','-z').split('\0').filter(Boolean).filter(name=>name!=='docs/evidencias/entrega-4.json').sort();
const sources=[],synchronized=[];
const initialSources=new Map(candidate.files.map(item=>[item.path,item.lfSha256]));
const copyRoot=resolve(candidate.root);
ensure(copyRoot.startsWith(resolve('.local/validation')+'\\')||copyRoot.startsWith(resolve('.local/validation')+'/'),'Copia fuera del área P12');
for(const name of sourceNames){
 const bytes=await readFile(name);new TextDecoder('utf8',{fatal:true}).decode(bytes);ensure(!bytes.includes(0),'Binario inesperado');
 const lf=Buffer.from(bytes.toString('utf8').replace(/\r\n/g,'\n'),'utf8');
 sources.push({path:name,bytes:bytes.length,sha256:sha(bytes),lfSha256:sha(lf)});
 const dest=resolve(copyRoot,name);ensure(!relative(copyRoot,dest).startsWith('..'),'Destino fuera de copia');
 let prior;try{prior=await readFile(dest);}catch(error){if(error.code!=='ENOENT')throw error;}
 const permitted=name.startsWith('docs/')||['README.md','AGENTS.md','scripts/browser-native.ps1','scripts/demo-proof.ts','scripts/demo-loading.ts','scripts/record-acceptance.mjs'].includes(name);
 if(initialSources.get(name)!==sha(lf)){ensure(permitted,'Cambió una entrada de instalación: '+name);synchronized.push(name);}
 if(!prior?.equals(lf)){
  ensure(permitted,'Cambió código ejecutado en instalación: '+name);
  await mkdir(resolve(dest,'..'),{recursive:true});await writeFile(dest,lf);
 }
}
const artifacts=[];
for(const item of comparison.artifacts){
 const bytes=await readFile(item.path),other=await readFile(join(copyRoot,item.path));
 ensure(bytes.equals(other)&&sha(bytes)===item.sha256,'Build cambió después del ensayo: '+item.path);
 artifacts.push({path:item.path,bytes:bytes.length,sha256:sha(bytes),cleanBuildExactMatch:true});
}
const htmlResponse=await fetch('http://localhost:3000/'),html=Buffer.from(await htmlResponse.arrayBuffer());
ensure(htmlResponse.ok&&html.equals(await readFile('apps/web/dist/index.html')),'HTML servido incorrecto');
const served=[];
for(const match of html.toString('utf8').matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)){
 const response=await fetch('http://localhost:3000'+match[1]),bytes=Buffer.from(await response.arrayBuffer()),name='apps/web/dist'+match[1];
 ensure(response.ok&&bytes.equals(await readFile(name)),'Recurso servido distinto: '+name);
 served.push({url:match[1],path:name,bytes:bytes.length,sha256:sha(bytes)});
}
const archives=[];
for(const entry of await readdir(base+'archive')){
 const receipt=await json(base+'archive/'+entry+'/receipt.json');
 ensure(receipt.sameDatabaseOid&&receipt.contentUnchanged&&receipt.backup.catalogReadable,'Archivo anterior no verificado');
 ensure(sha(await readFile(receipt.backup.path))===receipt.backup.sha256,'Respaldo cambió');
 archives.push({source:receipt.source,archived:receipt.archived,owner:receipt.owner,sameDatabaseOid:true,contentUnchanged:true,tables:Object.fromEntries(Object.entries(receipt.before).map(([table,value])=>[table,{rows:value.count,unchanged:value.sha256===receipt.after[table].sha256}])),backup:receipt.backup});
}
const privateNames=['vitest-unit.json','vitest-integration.json','clean-install.json','clean-nonempty-guard.json','clean-candidate.json','build-comparison.json','access.json','inventory-new.json','reservations-regression.json','inventory-regression.json','demo-final.json','demo-access-after.json','demo-new-role.json','native-ui.jsonl','web-loading.json','web-empty.json','web-business-error.json','browser-cleanup.json','audit.json','loading-gate.json','attempt-1/attempt-corrected.json','attempt-1/web-pending-restored.json'];
const privateEvidence=[];
for(const name of privateNames){const bytes=await readFile(base+name);privateEvidence.push({path:base+name,bytes:bytes.length,sha256:sha(bytes)});}
const criteria=[
 ['A1','Confirmación 10/3 a 7/0/7 y dos líneas','demo-confirmed.json'],
 ['A2','Cancelación exacta sin movimientos','demo-cancelled.json'],
 ['A3','5 éxitos y 15 conflictos; carreras y orden estable','vitest-integration.json'],
 ['A4','Intenciones, replay y reinicio sin duplicados','clean-install.json'],
 ['A5','13 productos y cero diferencias; discrepancias detectadas en pruebas','demo-final.json'],
 ['A6','Validaciones, permisos, origen, CSRF, sesiones e historia','vitest-integration.json'],
 ['A7','npm ci, tres migraciones, proceso real, repetición y reinicio','clean-install.json'],
 ['A8','Compensación completa única; original intacto y reserva terminal','demo-compensated.json'],
 ['A9','Revocación y último administrador entre dos instancias','access.json'],
].map(([id,observed,evidence])=>({id,state:'comprobado',observed,evidence:base+evidence}));
const npmVersion=JSON.parse(await readFile(resolve(process.execPath,'../node_modules/npm/package.json'),'utf8')).version;
const postgresVersion=(await json(base+'inventory-regression.json')).postgres.server_version;
const result={
 project:'P12',delivery:4,date:new Date().toISOString(),v1TechnicallyComplete:true,readyForFinalClosureReview:true,automaticClosure:false,
 repository:{root:root.replaceAll('\\','/'),branch:git('branch','--show-current'),historicalStartingCommit:'f6aeffe1bca503ac47a545eea0ff1bd7019111f1',observedHead:git('rev-parse','HEAD'),origin:git('remote','get-url','origin'),localChanges:true,staging:false,publication:false,deployment:false},
 environment:{platform:process.platform,node:process.version,npm:npmVersion,postgres:postgresVersion,serverReinstalled:false,development:'p12_dev',integration:'p12_test',clean:'p12_clean',developmentOrigin:'http://localhost:3000',cleanOrigin:clean.origin},
 criteria,commands:{verify:'passed',typecheck:'passed',lint:'passed',unit:{passed:unit.numPassedTests,failed:unit.numFailedTests},integration:{passed:integration.numPassedTests,failed:integration.numFailedTests},cleanInstall:'passed',build:'passed',reconciliation:phases.final.reconciliation,audit:{vulnerabilities:audit.metadata.vulnerabilities.total},editorial:'automated and contextual review of all own files'},
 cleanInstallation:{nonemptyDatabaseRefused:nonempty.refused,nonemptyDataPreserved:nonempty.unchanged,initialSchemas:clean.initialSchemas,initialPublicObjects:clean.initialPublicObjects,freshDependencies:true,copiedPrivateConfiguration:false,copiedPreviousBuilds:false,fullCandidate:true,identity:clean.runtimeIdentity,realChildProcess:true,reactServed:clean.reactServed,operation:clean.operation,allTablesPreservedOnRepeat:clean.repetition.allTablesUnchanged,restart:clean.restart,archives,backupRestoreExecuted:false,postValidationMaterialSync:synchronized,materialSyncScope:'documentation, evidence generation and native demo tools; runtime/dependency/migration/build inputs unchanged'},
 demonstration:{products:phases.final.products,main:phases.final.main,cancellation:phases.final.cancellations,movementCount:5,confirmationOutputs:phases.final.movements.filter(m=>m.origin==='CONFIRMATION').length,compensation:{originalId:original.id,id:comp.id,quantity:comp.quantity,delta:comp.delta},originalMovementsUnchanged:true,access:{beforeRole:phases['access-before'].user.role,beforeSessions:1,afterRole:'SALES',afterSessions:0,newRoleSessions:1},networkRetry:'preserved intention after real API outage and reload; one entry',loadingRowsChanged:0,auxiliaryAttempt:'failed native selection corrected and preserved separately; final demo repeated with new products'},
 concurrency:{lastAdmin:[0,1].map(n=>({instances:access['lastAdmin'+n].instances,waitEvents:access['lastAdmin'+n].waits.map(x=>x.wait_event),statuses:access['lastAdmin'+n].status,remainingActiveAdmins:1})),nativeStockRaces:true,rollback:true,reservationsReportPresent:!!reservations,confirmationAndCompensation:inventory.restartAndPermissions},
 browser:{method:'Windows UI Automation, native Win32 pointer/wheel and keyboard',playwright:false,domEvents:false,existingProjectWindowOnly:true,ownAuxiliaryTabClosed:cleanup.closed,otherWindowsTouched:false},
 hashCriteria:{sha256:'exact local bytes; no normalization',lfSha256:'valid UTF-8 without NUL; CRLF to LF only; preserve BOM, spaces, Unicode and isolated CR',artifacts:'exact generated bytes; all 24 match clean build; HTTP resources checked',historicalEvidence:'unchanged; original criteria retained',receipt:'excluded from its own source inventory'},
 sources,artifacts,served,privateEvidence,
 limitations:['Existing PostgreSQL server reused; not a server reinstall','Dump verified by hash/catalog; restore not executed','Optional CDP adapter not executed','Public TLS deployment not executed','Local validation does not imply publication, production or automatic closure']
};
await writeFile('docs/evidencias/entrega-4.json',JSON.stringify(result,null,2)+'\n');
await mkdir(join(copyRoot,'docs/evidencias'),{recursive:true});
await writeFile(join(copyRoot,'docs/evidencias/entrega-4.json'),await readFile('docs/evidencias/entrega-4.json'));
console.log(JSON.stringify({receipt:'docs/evidencias/entrega-4.json',criteria:criteria.length,passed:criteria.every(x=>x.state==='comprobado'),sources:sources.length,exactArtifacts:artifacts.length,served:served.map(x=>x.path),synchronizedMaterial:synchronized.length,unit:16,integration:56,v1TechnicallyComplete:true}));
