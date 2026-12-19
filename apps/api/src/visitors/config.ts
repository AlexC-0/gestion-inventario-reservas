import pg from 'pg';
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

export type Purpose = 'demo' | 'trial';
export type VisitorConfig = ReturnType<typeof visitorConfig>;
export const names = (purpose:Purpose) => {
  const prefix = 'inventory_' + purpose;
  return { databases:[prefix+'_a',prefix+'_b'], owner:prefix+'_owner', runtime:prefix+'_web' };
};

export function visitorConfig(purpose:Purpose, env:NodeJS.ProcessEnv) {
  const platform=env.VISITOR_PLATFORM??'local';
  if(platform!=='local' && platform!=='compose') throw new Error('Plataforma de visitantes desconocida.');
  const container=platform==='compose';
  const { VISITOR_MODE, VISITOR_INSTALLATION:installation, VISITOR_PASSWORD:password, VISITOR_ORIGIN:origin } = env;
  if (!['demo','trial'].includes(purpose) || VISITOR_MODE!==purpose ||
      !installation || !/^[0-9a-f]{32}$/.test(installation) || !password || !/^[0-9a-f]{64}$/.test(password))
    throw new Error('Configuración de visitantes incompleta o de otra finalidad.');
  const ttl=Number(env.VISITOR_TTL_SECONDS);
  if (!Number.isInteger(ttl) || ttl<60 || ttl>7200) throw new Error('Duración de visita inválida.');
  const port=(container?3200:3100)+(purpose==='demo'?0:1);
  if (!origin || new URL(origin).origin!==origin ||
      (!origin.startsWith('https://') && (env.NODE_ENV==='production' || process.env.NODE_ENV==='production' || origin!=='http://127.0.0.1:'+port)))
    throw new Error('Origen de visitantes inválido.');
  return { ...names(purpose), purpose, installation, password, origin, ttl, port,
    container, host:container?'0.0.0.0':'127.0.0.1',
    postgres:container?{host:'database',port:5432}:{host:'127.0.0.1',port:55432},
    cookie:container?'inventory_compose_'+purpose:'inventory_visit',
    secure:origin.startsWith('https://'), marker:'inventory:'+purpose+':'+installation };
}

export function visitorPurpose():Purpose {
  if(!process.env.VISITOR_PLATFORM || process.env.VISITOR_PLATFORM==='local') return 'demo';
  if(process.env.VISITOR_PLATFORM==='compose' && ['demo','trial'].includes(process.env.VISITOR_MODE??''))
    return process.env.VISITOR_MODE as Purpose;
  throw new Error('Perfil de visitantes desconocido.');
}

export function readVisitorConfig(purpose:Purpose) {
  if(process.env.VISITOR_PLATFORM && process.env.VISITOR_PLATFORM!=='local') {
    if(visitorPurpose()!==purpose) throw new Error('Finalidad incompatible con el contenedor.');
    const identity=readFileSync('/run/secrets/identity','utf8').trim();
    const [scope,installation]=identity.split(':');
    if(scope!==purpose || identity!==purpose+':'+installation) throw new Error('Perfil de instalación incorrecto.');
    return visitorConfig(purpose,{...process.env,VISITOR_INSTALLATION:installation,
      VISITOR_PASSWORD:readFileSync('/run/secrets/runtime','utf8').trim()});
  }
  return visitorConfig(purpose,{...parseEnv(readFileSync('.local/visitors/'+purpose+'.env','utf8')),VISITOR_PLATFORM:'local'});
}

export function visitorPools(config:VisitorConfig, ownerPassword?:string) {
  return config.databases.map(database=>new pg.Pool({
    ...config.postgres, database, user:ownerPassword?config.owner:config.runtime,
    password:ownerPassword??config.password, max:ownerPassword?1:4, application_name:'inventory-'+config.purpose,
    connectionTimeoutMillis:5000, idleTimeoutMillis:10000, statement_timeout:15000,
    idle_in_transaction_session_timeout:20000,
  }));
}
