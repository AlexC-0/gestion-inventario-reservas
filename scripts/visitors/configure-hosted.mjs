import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const [purpose,...extra]=process.argv.slice(2);
if(!['demo','trial'].includes(purpose) || extra.length) throw new Error('Indica demo o trial.');
const root=fileURLToPath(new URL('../../.local/hosting/',import.meta.url));
mkdirSync(root,{recursive:true,mode:0o700});
const file=root+purpose+'.env';
if(existsSync(file)) throw new Error('El perfil ya existe y se conserva.');
const secret=()=>randomBytes(42).toString('base64url')+'Aa7!';
writeFileSync(file,[
  'VISITOR_PLATFORM=hosted',
  'VISITOR_MODE='+purpose,
  'VISITOR_TTL_SECONDS=1800',
  'VISITOR_ORIGIN=',
  'VISITOR_NEON_HOST=',
  'VISITOR_INSTALLATION='+randomBytes(16).toString('hex'),
  'VISITOR_PASSWORD='+secret(),
  'VISITOR_OWNER_PASSWORD='+secret(),
  '',
].join('\n'),{flag:'wx',mode:0o600});
console.log('Perfil privado de alojamiento creado para '+purpose+'.');
