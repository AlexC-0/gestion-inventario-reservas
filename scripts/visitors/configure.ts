import { randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';

const dir='.local/visitors';
mkdirSync(dir,{recursive:true,mode:0o700});
const files=['demo','trial'].map(purpose=>dir+'/'+purpose);
if(files.some(file=>existsSync(file+'.env') || existsSync(file+'.owner.env')))
  throw new Error('Ya hay configuración de visitantes. Se conserva sin sobrescribir.');
for(const [index,file] of files.entries()) {
  const options={flag:'wx',mode:0o600};
  writeFileSync(file+'.env',[
    'VISITOR_MODE='+(index===0?'demo':'trial'),
    'VISITOR_INSTALLATION='+randomBytes(16).toString('hex'),
    'VISITOR_PASSWORD='+randomBytes(32).toString('hex'),
    'VISITOR_ORIGIN=http://127.0.0.1:'+(3100+index),
    'VISITOR_TTL_SECONDS=1800','',
  ].join('\n'),options);
  writeFileSync(file+'.owner.env','VISITOR_OWNER_PASSWORD='+randomBytes(32).toString('hex')+'\n',options);
}
console.log('Configuración privada de visitantes creada en .local/visitors.');
