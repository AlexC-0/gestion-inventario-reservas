import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
const files=execFileSync('git',['ls-files','--cached','--others','--exclude-standard','-z'],{encoding:'utf8'}).split('\0').filter(Boolean);
const own=files.filter(path=>path!=='package-lock.json');
const editorial=/generado por|elaborado por|autoría automática|coautoría|realizará los commits|se encarga del push/i;
const suspicious=[];
for(const path of own){
  const content=readFileSync(path,'utf8');
  if(path!=='scripts/review.mjs' && editorial.test(content))suspicious.push(path+': revisión editorial');
  if(/postgres(?:ql)?:\/\/[^\s:]+:(?!replace_local)[^\s@]+@/i.test(content))suspicious.push(path+': posible cadena privada');
  if(/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/.test(content))suspicious.push(path+': posible clave privada');
  if(/\u00c3[\u00a1\u00a9\u00b3\u00b1\u00ba]|\u00e2\u20ac|\ufffd/.test(content))suspicious.push(path+': revisar codificación');
}
if(suspicious.length){console.error(suspicious.join('\n'));process.exitCode=1;}
else console.log('Revisión automatizada: '+own.length+' archivos propios sin coincidencias editoriales o secretos reconocibles. Requiere revisión contextual.');
