import pg, { type PoolClient } from 'pg';
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { verifyVisitorDatabase } from './identity.js';

export type Purpose = 'demo' | 'trial';
export type VisitorConfig = ReturnType<typeof visitorConfig>;
export const names = (purpose:Purpose) => {
  const prefix = 'inventory_' + purpose;
  return { databases:[prefix+'_a',prefix+'_b'], owner:prefix+'_owner', runtime:prefix+'_web' };
};

// Los secretos alojados se generan localmente. Neon exige diversidad de caracteres.
export const isHostedPassword=(value:string|undefined):value is string =>
  typeof value==='string' && /^[A-Za-z0-9!@#$%&*+_-]{32,128}$/.test(value) &&
  /[A-Z]/.test(value) && /[a-z]/.test(value) && /\d/.test(value) && /[!@#$%&*+_-]/.test(value);

function hostedPostgres(host:string|undefined) {
  const endpoint=host?.match(/^(ep-[a-z0-9]+(?:-[a-z0-9]+)+)\.(?:[a-z0-9]+(?:-[a-z0-9]+)*\.)+neon\.tech$/)?.[1];
  if(!host || !endpoint || endpoint.endsWith('-pooler') || host.length>253)
    throw new Error('Indica el servidor directo de Neon.');
  return {endpoint, connection:{host,port:5432,ssl:{rejectUnauthorized:true,servername:host,minVersion:'TLSv1.2' as const},
    enableChannelBinding:true,sslnegotiation:'postgres' as const}};
}

export function visitorConfig(purpose:Purpose, env:NodeJS.ProcessEnv) {
  const platform=env.VISITOR_PLATFORM??'local';
  if(platform!=='local' && platform!=='compose' && platform!=='hosted') throw new Error('Plataforma de visitantes desconocida.');
  const container=platform==='compose';
  const hosted=platform==='hosted'?hostedPostgres(env.VISITOR_NEON_HOST):undefined;
  const { VISITOR_MODE, VISITOR_INSTALLATION:installation, VISITOR_PASSWORD:password } = env;
  const renderOrigin=hosted && env.RENDER==='true' &&
    /^https:\/\/[a-z0-9-]+\.onrender\.com$/.test(env.RENDER_EXTERNAL_URL??'')?env.RENDER_EXTERNAL_URL:undefined;
  const origin=env.VISITOR_ORIGIN||renderOrigin;
  if (!['demo','trial'].includes(purpose) || VISITOR_MODE!==purpose ||
      !installation || !/^[0-9a-f]{32}$/.test(installation) || !password ||
      !(hosted?isHostedPassword(password):/^[0-9a-f]{64}$/.test(password)))
    throw new Error('Configuración de visitantes incompleta o de otra finalidad.');
  const ttl=Number(env.VISITOR_TTL_SECONDS);
  if (!Number.isInteger(ttl) || ttl<60 || ttl>7200) throw new Error('Duración de visita inválida.');
  const port=hosted?Number(env.PORT??'10000'):(container?3200:3100)+(purpose==='demo'?0:1);
  if(!Number.isInteger(port) || port<1024 || port>65535) throw new Error('Puerto de visitantes no válido.');
  if (!origin || new URL(origin).origin!==origin ||
      (!origin.startsWith('https://') && (hosted || env.NODE_ENV==='production' || process.env.NODE_ENV==='production' || origin!=='http://127.0.0.1:'+port)))
    throw new Error('Origen de visitantes inválido.');
  return { ...names(purpose), purpose, installation, password, origin, ttl, port,
    container, hosted, lazy:Boolean(hosted), host:hosted||container?'0.0.0.0':'127.0.0.1',
    postgres:hosted?.connection??(container?{host:'database',port:5432}:{host:'127.0.0.1',port:55432}),
    cookie:hosted?'__Host-inventory_'+purpose:container?'inventory_compose_'+purpose:'inventory_visit',
    secure:origin.startsWith('https://'), marker:'inventory:'+purpose+':'+installation };
}

export function visitorPurpose():Purpose {
  if(!process.env.VISITOR_PLATFORM || process.env.VISITOR_PLATFORM==='local') return 'demo';
  if(['compose','hosted'].includes(process.env.VISITOR_PLATFORM) && ['demo','trial'].includes(process.env.VISITOR_MODE??''))
    return process.env.VISITOR_MODE as Purpose;
  throw new Error('Perfil de visitantes desconocido.');
}

export function readVisitorConfig(purpose:Purpose) {
  if(process.env.VISITOR_PLATFORM==='hosted') return visitorConfig(purpose,process.env);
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

export function visitorPools(config:VisitorConfig, ownerPassword?:string, verifyRuntime=true) {
  return config.databases.map(database=>{
    // pg-pool verifica cada cliente nuevo antes de entregarlo, incluso tras una reconexión.
    const guard=config.hosted && !ownerPassword && verifyRuntime?{
      verify(client:PoolClient,done:(error?:Error)=>void) {
        void verifyVisitorDatabase(client,config,database).then(()=>done(),error=>done(error as Error));
      },
    }:{};
    return new pg.Pool({
      ...guard,
      ...config.postgres, database, user:ownerPassword?config.owner:config.runtime,
      password:ownerPassword??config.password, max:ownerPassword?1:config.hosted?2:4, application_name:'inventory-'+config.purpose,
      connectionTimeoutMillis:config.hosted?10000:5000, idleTimeoutMillis:config.hosted?5000:10000, statement_timeout:15000,
      idle_in_transaction_session_timeout:20000,
    });
  });
}
