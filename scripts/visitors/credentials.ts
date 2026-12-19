import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import type { VisitorConfig } from '../../apps/api/src/visitors/config.js';
import { isHostedPassword } from '../../apps/api/src/visitors/config.js';

export function ownerPassword(config:VisitorConfig) {
  const password=config.hosted?process.env.VISITOR_OWNER_PASSWORD
    :config.container?readFileSync('/run/secrets/owner','utf8').trim()
    :parseEnv(readFileSync('.local/visitors/'+config.purpose+'.owner.env','utf8')).VISITOR_OWNER_PASSWORD;
  if(!password || !(config.hosted?isHostedPassword(password):/^[0-9a-f]{64}$/.test(password)) || password===config.password)
    throw new Error('Configuración de migración inválida.');
  return password;
}
