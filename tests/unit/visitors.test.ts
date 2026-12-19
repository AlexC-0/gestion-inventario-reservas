import { describe, expect, it } from 'vitest';
import { visitorConfig } from '../../apps/api/src/visitors/config.js';
import { readPending, savePending, switchVisitor, type ReservationPending } from '../../apps/web/src/reservation-pending.js';

const settings={VISITOR_MODE:'demo',VISITOR_INSTALLATION:'a'.repeat(32),VISITOR_PASSWORD:'b'.repeat(64),
  VISITOR_TTL_SECONDS:'1800',VISITOR_ORIGIN:'http://127.0.0.1:3100'};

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
