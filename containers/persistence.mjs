import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const cwd=fileURLToPath(new URL('../',import.meta.url));
const project='inventory-visitors-trial';
const origin='http://127.0.0.1:3201';
const docker=(...args)=>execFileSync('docker',args,{cwd,encoding:'utf8',timeout:150000,windowsHide:true}).trim();
const compose=(...args)=>docker('compose','-f','compose.yaml','--env-file','containers/trial.env',...args);
const run=(...args)=>compose('run','--rm','--no-deps','prepare',...args);
const endpoint=process.env.DOCKER_HOST || JSON.parse(docker('context','inspect'))[0].Endpoints.docker.Host;
assert.match(endpoint,/^(npipe|unix):\/\//);
const config=JSON.parse(compose('config','--format','json'));
assert.equal(config.name,project);
assert.equal(config.services.web.environment.VISITOR_MODE,'trial');
assert.equal(config.services.web.environment.VISITOR_ORIGIN,origin);

function inspect() {
  const [db,web]=JSON.parse(docker('inspect',project+'-database-1',project+'-web-1'));
  for(const service of [db,web]) {
    assert.equal(service.Config.Labels['com.docker.compose.project'],project);
    assert.equal(service.State.Health.Status,'healthy');
  }
  assert.equal(web.Config.User,'node');
  assert.equal(web.HostConfig.ReadonlyRootfs,true);
  assert.deepEqual(web.Mounts.filter(m=>m.Destination.startsWith('/run/secrets/')).map(m=>m.Destination).sort(),
    ['/run/secrets/identity','/run/secrets/runtime']);
  assert.ok(web.Config.Env.includes('VISITOR_MODE=trial'));
  assert.ok(web.Config.Env.includes('VISITOR_ORIGIN='+origin));
  assert.deepEqual(web.HostConfig.PortBindings,{'3201/tcp':[{HostIp:'127.0.0.1',HostPort:'3201'}]});
  assert.equal(Object.keys(db.HostConfig.PortBindings??{}).length,0);
  assert.deepEqual(Object.keys(db.NetworkSettings.Networks),[project+'_storage']);
  assert.equal(JSON.parse(docker('network','inspect',project+'_storage'))[0].Internal,true);
  const volume=db.Mounts.find(m=>m.Destination==='/var/lib/postgresql');
  assert.equal(volume?.Name,project+'_data');
  return {db:db.Id,web:web.Id,volume:volume.Name};
}

async function request(path,status,visit,body,key) {
  const headers={origin};
  if(visit) Object.assign(headers,{cookie:visit.cookie,'x-csrf-token':visit.csrf,'x-visitor-id':visit.id});
  if(key) headers['idempotency-key']=key;
  if(body) headers['content-type']='application/json';
  const res=await fetch(origin+'/api/'+path,{method:body?'POST':'GET',headers,body:JSON.stringify(body),
    signal:AbortSignal.timeout(8000),redirect:'error'});
  assert.equal(res.status,status,path+' · HTTP '+res.status);
  return {data:await res.json(),headers:res.headers};
}

async function ready() {
  for(let i=0;i<60;i++) {
    try {
      const {data}=await request('health',200);
      if(data.mode==='demo' && data.status==='ok' && data.duration===600) return;
    } catch { /* El proceso puede estar arrancando. */ }
    await wait(1000);
  }
  throw new Error('El servicio de pruebas no está disponible.');
}

async function enter(previous) {
  const {headers}=await request(previous?'demo/reset':'demo/start',200,previous,{});
  const raw=headers.get('set-cookie');
  assert.ok(raw?.startsWith('inventory_compose_trial=') && raw.includes('HttpOnly; SameSite=Strict'));
  const cookie=raw.split(';')[0];
  const res=await fetch(origin+'/api/session',{headers:{cookie},redirect:'error',signal:AbortSignal.timeout(8000)});
  assert.equal(res.status,200);
  const {user,csrfToken}=await res.json();
  assert.equal(user.role,'SALES');
  return {cookie,id:user.id,csrf:csrfToken};
}

async function stock(visit,expected) {
  const {data:{products}}=await request('products',200,visit);
  assert.equal(products.length,6);
  const box=products.find(product=>product.sku==='ALM-CAJA-40L');
  assert.deepEqual([box.physical,box.reserved,box.available],expected);
  return box.id;
}

const initial=inspect();
console.log(run('check','trial'));
await ready();
let a,b;
try {
  a=await enter();
  b=await enter();
  assert.notEqual(a.id,b.id);
  assert.equal((await request('demo/start',503,undefined,{})).data.error.code,'DEMO_FULL');
  const box=await stock(a,[10,0,10]);
  assert.notEqual(await stock(b,[10,0,10]),box);
  const order={reason:'Preparar envío',lines:[{productId:box,quantity:3}]};
  const key=randomUUID();
  const created=await request('reservations',201,a,order,key);
  const path='reservations/'+created.data.id;
  await request(path,404,b);
  async function retained() {
    await ready();
    assert.equal((await request('session',200,a)).data.user.id,a.id);
    assert.equal(await stock(a,[10,3,7]),box);
    await stock(b,[10,0,10]);
    const replay=await request('reservations',201,a,order,key);
    assert.equal(replay.headers.get('idempotency-replayed'),'true');
    assert.equal(replay.data.id,created.data.id);
    assert.equal((await request('reservations',200,a)).data.items.length,1);
  }
  // El identificador alternativo solo existe en memoria en el servicio de preparación.
  compose('run','--rm','--no-deps','--entrypoint','node','prepare','--import','tsx','--input-type=module','-e',`
    import assert from 'node:assert/strict';
    import { randomBytes } from 'node:crypto';
    import { readVisitorConfig } from './apps/api/src/visitors/config.ts';
    import { provision } from './scripts/visitors/bootstrap.ts';
    import { ownerPassword } from './scripts/visitors/credentials.ts';
    const config=readVisitorConfig('trial');
    const installation=randomBytes(16).toString('hex');
    const other={...config,installation,marker:'inventory:trial:'+installation};
    await assert.rejects(provision(other,ownerPassword(config)),/Clúster de inventario no reconocido/);
  `);
  await retained();
  console.log('Identidad ajena rechazada con la actividad intacta.');
  run('prepare','trial');
  await retained();
  console.log('Preparación repetida sin duplicar catálogo ni reserva.');
  compose('restart','web');
  await retained();
  console.log('Reinicio de la aplicación con ambas sesiones vigentes.');
  compose('kill','-s','SIGKILL','web');
  compose('up','-d','--no-deps','--wait','web');
  await retained();
  console.log('Recuperación tras interrumpir el proceso web.');
  compose('up','-d','--force-recreate','--wait','--wait-timeout','120');
  const next=inspect();
  assert.notEqual(initial.db,next.db);
  assert.notEqual(initial.web,next.web);
  assert.equal(initial.volume,next.volume);
  await retained();
  console.log('Contenedores recreados con el mismo volumen y la misma respuesta idempotente.');
  await request(path+'/confirm',200,a,{reason:'Salida de almacén'},randomUUID());
  await stock(a,[7,0,7]);
  const oldB=b;
  b=await enter(b);
  await request('session',401,oldB);
  await stock(a,[7,0,7]);
  await stock(b,[10,0,10]);
  const oldA=a;
  a=await enter(a);
  await request('session',401,oldA);
  await stock(a,[10,0,10]);
  await stock(b,[10,0,10]);
  console.log('Restauración independiente de ambas plazas.');
} finally {
  for(const visitor of [a,b]) if(visitor) await request('logout',200,visitor,{});
}
console.log(run('check','trial'));
