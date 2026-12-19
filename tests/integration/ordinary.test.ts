import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { buildApp } from '../../apps/api/src/app.js';
import { required } from '../../apps/api/src/config.js';
import { makeSeedFixture, seedAccounts } from './seed-fixtures.js';

it('conserva el acceso ordinario, los tres roles y las rutas sin admisión de visitantes',async()=>{
  const fixture=await makeSeedFixture();
  const origin='http://localhost:3000';
  const app=await buildApp({origins:[origin],secureCookie:false,databaseUrl:required('TEST_DATABASE_URL'),
    sessionTtlSeconds:3600},fixture.runtime);
  try {
    await seedAccounts(fixture);
    const health=await app.inject('/api/health');
    expect(health.json()).toEqual({status:'ok',project:'Inventario y reservas'});
    expect((await app.inject({method:'POST',url:'/api/demo/start',payload:{},headers:{origin}})).statusCode).toBe(401);
    async function login(username:string,variable:string) {
      const res=await app.inject({method:'POST',url:'/api/login',headers:{origin},payload:{username,password:required(variable)}});
      expect(res.statusCode).toBe(200);
      const cookie=String(res.headers['set-cookie']).split(';')[0]!;
      expect(cookie).toMatch(/^p12_session=/);
      const session=(await app.inject({url:'/api/session',headers:{cookie}})).json();
      return {origin,cookie,'x-csrf-token':session.csrfToken};
    }
    const operations=await login('operaciones','DEMO_OPERATIONS_PASSWORD');
    const sales=await login('comercial','DEMO_SALES_PASSWORD');
    const admin=await login('administracion','DEMO_ADMIN_PASSWORD');
    const post=(path:string,actor:typeof sales,payload:object)=>app.inject({method:'POST',url:'/api/'+path,
      headers:{...actor,'idempotency-key':randomUUID()},payload});
    expect((await post('demo/start',sales,{})).statusCode).toBe(404);
    expect((await app.inject({url:'/api/users',headers:admin})).statusCode).toBe(200);
    expect((await app.inject({url:'/api/users',headers:sales})).statusCode).toBe(403);
    const product=await post('products',operations,{sku:'ALM-BOLSA',name:'Bolsa de envío',reason:'Alta'});
    expect(product.statusCode).toBe(201);
    const id=product.json().id;
    const movement={type:'IN',quantity:10,reason:'Recepción'};
    expect((await post('products/'+id+'/movements',sales,movement)).statusCode).toBe(403);
    expect((await post('products/'+id+'/movements',operations,movement)).statusCode).toBe(201);
    const order=await post('reservations',sales,{lines:[{productId:id,quantity:3}],reason:'Pedido'});
    expect(order.statusCode).toBe(201);
    const confirm=await post('reservations/'+order.json().id+'/confirm',sales,{reason:'Enviado'});
    expect(confirm.statusCode).toBe(200);
    expect((await app.inject({url:'/api/products/'+id,headers:sales})).json()).toMatchObject({physical:7,reserved:0,available:7});
    expect((await app.inject({url:'/api/reconciliation',headers:operations})).json().summary.differences).toBe(0);
    for(const headers of [sales,operations,admin]) expect((await post('logout',headers,{})).statusCode).toBe(200);
    expect((await app.inject({url:'/api/session',headers:sales})).statusCode).toBe(401);
  } finally {await app.close();await fixture.close();}
});
