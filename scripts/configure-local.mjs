import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
if (existsSync('.env')) throw new Error('.env ya existe; se conserva sin cambios.');
let text = readFileSync('.env.example', 'utf8');
const secret = () => randomBytes(24).toString('hex');
const migration = secret(), runtime = secret();
text = text.replaceAll('p12_migrator:replace_local', 'p12_migrator:' + migration)
  .replaceAll('p12_runtime:replace_local', 'p12_runtime:' + runtime)
  .replace('P12_MIGRATOR_PASSWORD=replace_local', 'P12_MIGRATOR_PASSWORD=' + migration)
  .replace('P12_RUNTIME_PASSWORD=replace_local', 'P12_RUNTIME_PASSWORD=' + runtime);
text = text.replaceAll(/=replace_local/g, () => '=' + secret());
writeFileSync('.env', text, { flag: 'wx' });
mkdirSync('.local', { recursive: true });
console.log('Configuración local creada. Credenciales solo en .env, excluido de Git.');
