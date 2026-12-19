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
  const { VISITOR_MODE, VISITOR_INSTALLATION:installation, VISITOR_PASSWORD:password, VISITOR_ORIGIN:origin } = env;
  if (!['demo','trial'].includes(purpose) || VISITOR_MODE!==purpose ||
      !installation || !/^[0-9a-f]{32}$/.test(installation) || !password || !/^[0-9a-f]{64}$/.test(password))
    throw new Error('Configuración de visitantes incompleta o de otra finalidad.');
  const ttl=Number(env.VISITOR_TTL_SECONDS);
  if (!Number.isInteger(ttl) || ttl<60 || ttl>7200) throw new Error('Duración de visita inválida.');
  const port=purpose==='demo'?3100:3101;
  if (!origin || new URL(origin).origin!==origin ||
      (!origin.startsWith('https://') && (process.env.NODE_ENV==='production' || origin!=='http://127.0.0.1:'+port)))
    throw new Error('Origen de visitantes inválido.');
  return { ...names(purpose), purpose, installation, password, origin, ttl, port,
    secure:origin.startsWith('https://'), marker:'inventory:'+purpose+':'+installation };
}

export function readVisitorConfig(purpose:Purpose) {
  return visitorConfig(purpose,parseEnv(readFileSync('.local/visitors/'+purpose+'.env','utf8')));
}

export function visitorPools(config:VisitorConfig, ownerPassword?:string) {
  return config.databases.map(database=>new pg.Pool({
    host:'127.0.0.1', port:55432, database, user:ownerPassword?config.owner:config.runtime,
    password:ownerPassword??config.password, max:ownerPassword?1:4, application_name:'inventory-'+config.purpose,
    connectionTimeoutMillis:5000, idleTimeoutMillis:10000, statement_timeout:15000,
    idle_in_transaction_session_timeout:20000,
  }));
}
