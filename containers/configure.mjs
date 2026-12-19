import { randomBytes } from 'node:crypto';
import { chmodSync, existsSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root=fileURLToPath(new URL('../.local/containers/',import.meta.url));
const hex=size=>randomBytes(size).toString('hex');
const values=new Set();
for(const purpose of ['demo','trial']) {
  const dir=root+purpose;
  const files={identity:purpose+':'+hex(16),bootstrap:hex(32),owner:hex(32),runtime:hex(32)};
  if(!existsSync(dir)) {
    mkdirSync(dir,{recursive:true,mode:0o700});
    // El directorio privado permite montar ficheros de solo lectura con distintos UID.
    for(const [name,value] of Object.entries(files)) {
      writeFileSync(dir+'/'+name,value+'\n',{flag:'wx',mode:0o444});
      if(process.platform!=='win32') chmodSync(dir+'/'+name,0o444);
    }
  }
  const stat=lstatSync(dir);
  if(!stat.isDirectory() || (process.platform!=='win32' && (stat.mode&0o077)))
    throw new Error('El directorio de secretos debe ser privado.');
  for(const name of Object.keys(files)) {
    const file=dir+'/'+name;
    if(!existsSync(file) || !lstatSync(file).isFile()) throw new Error('Instalación incompleta. Recupera sus secretos originales.');
    const value=readFileSync(file,'utf8').trim();
    const pattern=name==='identity'?new RegExp('^'+purpose+':[0-9a-f]{32}$'):/^[0-9a-f]{64}$/;
    const secret=value.split(':').at(-1);
    if(!pattern.test(value) || values.has(secret)) throw new Error('Secretos incompatibles o repetidos.');
    values.add(secret);
  }
  console.log('Inventario y reservas · Configuración privada disponible para '+purpose);
}
