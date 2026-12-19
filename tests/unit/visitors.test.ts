import { describe, expect, it } from 'vitest';
import { visitorConfig, visitorPools } from '../../apps/api/src/visitors/config.js';
import { databaseUnavailable } from '../../apps/api/src/errors.js';
import { readPending, savePending, switchVisitor, type ReservationPending } from '../../apps/web/src/reservation-pending.js';

const settings={VISITOR_MODE:'demo',VISITOR_INSTALLATION:'a'.repeat(32),VISITOR_PASSWORD:'b'.repeat(64),
  VISITOR_TTL_SECONDS:'1800',VISITOR_ORIGIN:'http://127.0.0.1:3100'};
const managed={...settings,VISITOR_PLATFORM:'hosted',VISITOR_ORIGIN:'https://inventario-y-reservas.onrender.com',
  VISITOR_NEON_HOST:'ep-inventory-example.eu-central-1.aws.neon.tech',VISITOR_PASSWORD:'x'.repeat(36)+'Aa7!',PORT:'10001'};

describe('Configuración y sesiones de visitantes',()=>{
  it('solo permite el perfil solicitado y destinos exclusivos',()=>{
    expect(()=>visitorConfig('demo',{})).toThrow();
    expect(()=>visitorConfig('trial',settings)).toThrow();
    expect(()=>visitorConfig('demo',{...settings,VISITOR_PASSWORD:'replace_local'})).toThrow();
    const local=visitorConfig('demo',settings);
    expect(local.databases).toEqual(['inventory_demo_a','inventory_demo_b']);
    expect(local.secure).toBe(false);
    expect(visitorConfig('demo',{...settings,VISITOR_ORIGIN:'https://demo.example.invalid'}).secure).toBe(true);
  });
  it('separa redes, cookies y orígenes, y exige HTTPS en producción',()=>{
    const local=visitorConfig('demo',settings);
    expect(local.postgres).toEqual({host:'127.0.0.1',port:55432});
    expect(local.host).toBe('127.0.0.1');
    expect(local.cookie).toBe('inventory_visit');
    const env={...settings,VISITOR_PLATFORM:'compose',VISITOR_ORIGIN:'http://127.0.0.1:3200'};
    const demo=visitorConfig('demo',env);
    expect(demo.postgres).toEqual({host:'database',port:5432});
    expect(demo.cookie).not.toBe(local.cookie);
    const trial=visitorConfig('trial',{...env,VISITOR_MODE:'trial',VISITOR_ORIGIN:'http://127.0.0.1:3201'});
    expect(trial.cookie).not.toBe(demo.cookie);
    expect(()=>visitorConfig('demo',{...env,VISITOR_PLATFORM:'other'})).toThrow();
    expect(()=>visitorConfig('demo',{...env,VISITOR_ORIGIN:settings.VISITOR_ORIGIN})).toThrow();
    expect(()=>visitorConfig('demo',{...env,NODE_ENV:'production'})).toThrow();
    expect(visitorConfig('demo',{...env,NODE_ENV:'production',VISITOR_ORIGIN:'https://inventario.alexcobian.com'}).secure).toBe(true);
  });
  it('valida certificado y nombre, utiliza el puerto del proveedor y limita las conexiones',async()=>{
    const config=visitorConfig('demo',managed);
    expect(config).toMatchObject({port:10001,host:'0.0.0.0',cookie:'__Host-inventory_demo',secure:true,lazy:true,
      hosted:{endpoint:'ep-inventory-example'}});
    expect(config.postgres).toMatchObject({host:managed.VISITOR_NEON_HOST,port:5432,enableChannelBinding:true,
      ssl:{rejectUnauthorized:true,servername:managed.VISITOR_NEON_HOST,minVersion:'TLSv1.2'}});
    const pools=visitorPools(config);
    try { for(const pool of pools) expect(pool.idleCount+pool.totalCount).toBe(0); }
    finally {await Promise.all(pools.map(pool=>pool.end()));}
    expect(()=>visitorConfig('demo',{...managed,PORT:'80'})).toThrow('Puerto');
    expect(()=>visitorConfig('demo',{...managed,VISITOR_ORIGIN:settings.VISITOR_ORIGIN})).toThrow('Origen');
    expect(()=>visitorConfig('demo',{...managed,VISITOR_PASSWORD:settings.VISITOR_PASSWORD})).toThrow('Configuración');
    const renderEnv={...managed,VISITOR_ORIGIN:'',RENDER:'true',RENDER_EXTERNAL_URL:managed.VISITOR_ORIGIN};
    expect(visitorConfig('demo',renderEnv).origin).toBe(managed.VISITOR_ORIGIN);
    expect(()=>visitorConfig('demo',{...renderEnv,RENDER_EXTERNAL_URL:'https://example.invalid'})).toThrow('Origen');
  });
  it.each(['127.0.0.1','ep-inventory-example-pooler.eu-central-1.aws.neon.tech','ep-inventory-example.region.neon.tech.invalid',
    'https://ep-inventory-example.region.neon.tech','ep-inventory-example.region.neon.tech:5432'])(
    'rechaza el destino administrado %s',host=>{
      expect(()=>visitorConfig('demo',{...managed,VISITOR_NEON_HOST:host})).toThrow('servidor directo');
    });
  it('clasifica interrupciones y agotamiento del tiempo de conexión',()=>{
    expect(databaseUnavailable(new Error('Connection terminated due to connection timeout'))).toBe(true);
    expect(databaseUnavailable({code:'57P03'})).toBe(true);
    expect(databaseUnavailable({code:'08003'})).toBe(true);
    expect(databaseUnavailable({code:'23505'})).toBe(false);
    expect(databaseUnavailable({code:'ERR_TLS_CERT_ALTNAME_INVALID'})).toBe(false);
  });
  it.each(['0','59','7201','1.2','abc'])('rechaza duración %s',ttl=>{
    expect(()=>visitorConfig('demo',{...settings,VISITOR_TTL_SECONDS:ttl})).toThrow();
  });
  it.each(['http://example.invalid','http://127.0.0.1:3000','https://demo.example.invalid/path','*'])('rechaza origen %s',origin=>{
    expect(()=>visitorConfig('demo',{...settings,VISITOR_ORIGIN:origin})).toThrow();
  });
  it('mantiene cuerpo y clave en recarga y retira solo las intenciones de la visita anterior',()=>{
    const values=new Map<string,string>();
    const storage={getItem:(key:string)=>values.get(key)??null,setItem:(key:string,value:string)=>{values.set(key,value);},
      removeItem:(key:string)=>{values.delete(key);}};
    const pending:ReservationPending={actorId:'uno',key:'pedido',kind:'reservation-create',resource:'/reservations',
      body:{reason:'Preparar envío',lines:[{productId:'caja',quantity:3}]}};
    storage.setItem('p12.pending.otro','movimiento');
    switchVisitor(storage,'uno');
    savePending(storage,pending);
    switchVisitor(storage,'uno');
    expect(readPending(storage,'uno',pending.kind)).toEqual(pending);
    expect(readPending(storage,'dos',pending.kind)).toBeNull();
    switchVisitor(storage,'dos');
    expect(readPending(storage,'uno',pending.kind)).toBeNull();
    savePending(storage,{...pending,actorId:'dos'});
    switchVisitor(storage);
    expect([...values.values()]).toEqual(['movimiento']);
  });
});
