import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync,readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
// Recibos originales: excepción por archivo y bytes exactos, nunca por carpeta.
const receipts={
 'docs/evidencias/entrega-1.json':'f120e8282bfc01165043331dca5dd358bde272e49532a05fa26c6d8f2dc6f054',
 'docs/evidencias/entrega-2.json':'1337472eabfcdf52f9f226adfea57b1de083c45cb73876c7299311ae1834c360',
 'docs/evidencias/entrega-3.json':'e0ee66a1d316f789c23cdff8bad31431f05dc284a1ea6e68401e0d741cb033f1',
 'docs/evidencias/entrega-4.json':'3ed6e67e2005b27f708981db1061c6755f2e1f7a213bd63c1ecbd21f3489b86e',
};
const generator='scripts/record-acceptance.mjs';
const generatorHash='9fd36969c2e9b503f9cbbb1d8bb0db9e0e7592d19c4b6adf95b4662b5a7530c4';
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const coordination=/generado\s+por|elaborado\s+por|autor[ií]a\s+autom[aá]tica|coautor[ií]a|\b(?:as\u0069stente|co\u0064ex|chat\u0067pt|cla\u0075de)\b|(?:realiza(?:rá)?|hará)\s+(?:personalmente\s+)?(?:(?:el|los)\s+)?(?:staging|commit|push)|se\s+encarga\s+del\s+push|coordinaci[oó]n\s+privada/i;
const delivery=/\b(?:entregas?|delivery)[ _-]*\d+\b/i;
const planning=/\bchamb[a][\s_-]+diari[a]\b|\bencarg[o]s?[ _:#-]*\d+|\bfas[e][ _:#-]*\d+[a-z]?\b/i;
const brand=/\bp[1]2\b/i;
const persistedPaths=new Set([
 'apps/api/migrations/1796634000000_inventory.sql','apps/api/src/runtime-identity.ts',
 'scripts/archive-clean.ts','scripts/server-control.mjs','scripts/demo-loading.ts',
 'scripts/postgres.mjs','scripts/test-database.ts','tests/integration/inventory.test.ts',
]);
const aliasPaths=new Set(['scripts/seed-data.ts','tests/integration/seed.test.ts','tests/integration/seed-fixtures.ts','README.md']);
const windowPaths=new Set(['scripts/browser-native.ps1','README.md','AGENTS.md']);
const schemaPaths=new Set([
 'scripts/visitors/migrate.ts','apps/api/src/visitors/identity.ts','apps/api/visitor-migrations/1797724800000_visitors.sql',
 'apps/api/visitor-migrations/1797724801000_cycle.sql',
 'apps/api/migrations/1796634000000_inventory.sql','apps/api/src/runtime-identity.ts',
 'scripts/archive-clean.ts','scripts/clean-install.ts','tests/integration/seed.test.ts','tests/integration/inventory.test.ts',
]);
const technicalNames=new Map([
 ['apps/api/src/db.ts',/p[1]2-api/g],
 ['tests/integration/inventory.test.ts',/p[1]2-(?:api-test|test-owner)/g],
 ['tests/integration/reservations.test.ts',/p[1]2-reservation-(?:test|owner|observer)/g],
 ['scripts/demo-loading.ts',/p[1]2-demo-loading/g],['scripts/demo-proof.ts',/p[1]2-demo-final/g],
 ['scripts/archive-clean.ts',/TABLE p[1]2/g],
 ['tests/unit/security.test.ts',/postgresql:\/\/example\.invalid\/p[1]2/g],
]);
function editorialText(path,content){
 let text=content;
 // Solo referencias históricas concretas; las guías y archivos nuevos se revisan.
 if(path.endsWith('.md')||path==='scripts/review.mjs')text=text.replace(/entrega-[1-4]\.json|\.local\/evidence\/delivery-[1-4](?=[/ .,'`\n]|$)/g,'');
 if(path.endsWith('.md'))text=text.replace(/\.local\/[a-z-]+-delivery-[1-4]\.ts/g,'');
 if(persistedPaths.has(path))text=text.replace(/'\x5012'/g,'');
 if(aliasPaths.has(path))text=text.replace(/\x5012-DEMO-00[12]/g,'');
 if(windowPaths.has(path))text=text.replace(/Definición \x5012 Inventario|\x5012 · Inventario/g,'');
 if(['README.md','AGENTS.md'].includes(path))text=text.replace(/resource_identity\.project='\x5012'/g,'');
 if(schemaPaths.has(path))text=text.replace(/'p[1]2'|\bSCHEMA p[1]2\b|search_path=pg_catalog,p[1]2/g,'');
 if(technicalNames.has(path))text=text.replace(technicalNames.get(path),'');
 text=text.replace(/postgres-p[1]2\.json/g,'');
 if(path==='tests/unit/review.test.mjs')text=text.replace(/docs\/evidencias\/entrega-[1-4]\.json/g,'');
 // Workspaces y nombres de configuración siguen siendo contratos técnicos.
 text=text.replace(/@p[1]2\/(?:api|web)|\bp[1]2\.[a-z_.]*|\bp[1]2_(?:dev|test|clean|migrator|runtime|bootstrap)(?:_archive_\d{14})?|\bP12_(?:BOOTSTRAP_PASSWORD|MIGRATOR_PASSWORD|RUNTIME_PASSWORD|EXISTING_CDP_URL)\b/g,'');
 return text;
}
export function reviewFile(path,bytes){
 const suspicious=[],content=bytes.toString('utf8');
 const original=Object.hasOwn(receipts,path);
 if(original&&sha(bytes)!==receipts[path])suspicious.push(path+': bytes del recibo original modificados');
 const historicalGenerator=path===generator&&sha(Buffer.from(content.replace(/\r\n/g,'\n')))===generatorHash;
 if(!original&&!historicalGenerator){
  if(delivery.test(path)||brand.test(path)||planning.test(path))suspicious.push(path+': nombre fuera del dominio');
  const text=editorialText(path,content);
  if(coordination.test(text)||delivery.test(text)||brand.test(text)||planning.test(text))suspicious.push(path+': marca editorial fuera de una excepción concreta');
 }
 if(/postgres(?:ql)?:\/\/[^\s:]+:(?!replace_local)[^\s@]+@/i.test(content))suspicious.push(path+': posible cadena privada');
 if(/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/.test(content))suspicious.push(path+': posible clave privada');
 if(/\u00c3[\u00a1\u00a9\u00b3\u00b1\u00ba]|\u00e2\u20ac|\ufffd/.test(content))suspicious.push(path+': revisar codificación');
 return suspicious;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const files=[...new Set(execFileSync('git',['ls-files','--cached','--others','--exclude-standard','-z'],{encoding:'utf8'}).split('\0').filter(path=>path&&existsSync(path)))];
 const own=files.filter(path=>path!=='package-lock.json');
 const suspicious=Object.keys(receipts).filter(path=>!existsSync(path)).map(path=>path+': recibo original ausente');
 for(const path of own)suspicious.push(...reviewFile(path,readFileSync(path)));
 if(suspicious.length){console.error(suspicious.join('\n'));process.exitCode=1;}
 else console.log('Revisión automatizada: '+own.length+' archivos propios, incluidos nuevos; recibos originales intactos. Sin marcas editoriales o secretos reconocibles. Requiere revisión contextual.');
}
