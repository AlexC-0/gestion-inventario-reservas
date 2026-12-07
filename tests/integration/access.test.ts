import { randomUUID } from 'node:crypto';
import { mkdir,writeFile } from 'node:fs/promises';
import { beforeAll,afterAll,describe,it,expect } from 'vitest';
import { makeDelivery3Harness,type Delivery3Harness,type TestSession } from './delivery3-fixtures.js';
import { createPool } from '../../apps/api/src/db.js';
import { buildApp } from '../../apps/api/src/app.js';
import { hashPassword } from '../../apps/api/src/auth/password.js';
import { required } from '../../apps/api/src/config.js';
describe('Entrega 3: accesos revocables y último administrador',()=>{
 let h:Delivery3Harness;const evidence:Record<string,unknown>={};
 beforeAll(async()=>{h=await makeDelivery3Harness('access');});
 afterAll(async()=>{await mkdir('.local/evidence/delivery-4',{recursive:true});await writeFile('.local/evidence/delivery-4/access.json',JSON.stringify(evidence,null,2));await h.close();});
 const profile=(role='SALES',active=true)=>({displayName:'Cuenta de acceso ficticia',role,active});
 const patch=(id:string,role='SALES',active=true,actor=h.admin)=>h.request('PATCH','/api/users/'+id,profile(role,active),actor);
 async function created(role='SALES'){
  const username='d3-access-'+randomUUID();
  const response=await h.request('POST','/api/users',{username,password:required('DEMO_ADMIN_PASSWORD'),...profile(role)},h.admin);
  expect(response.statusCode).toBe(201);const user=response.json().user;h.track(user.id);return user as {id:string;username:string};
 }
 it('permite solo Administración, valida entradas y nunca devuelve credenciales',async()=>{
  for(const session of [h.sales,h.operations]){
   expect((await h.get('/api/users',session)).statusCode).toBe(403);
   expect((await h.request('POST','/api/users',{username:'invalido',password:required('DEMO_ADMIN_PASSWORD'),...profile()},session)).statusCode).toBe(403);
  }
  expect((await h.request('POST','/api/users',{username:'invalido',password:'short',...profile()},h.admin)).statusCode).toBe(400);
  const target=await created();
  expect((await h.request('POST','/api/users',{username:target.username,password:required('DEMO_ADMIN_PASSWORD'),...profile()},h.admin)).statusCode).toBe(409);
  expect((await h.request('PATCH','/api/users/'+target.id,{...profile(),username:'otro'},h.admin)).statusCode).toBe(400);
  expect((await patch(target.id,'INVALID')).statusCode).toBe(400);
  const listing=await h.get('/api/users?page=1',h.admin);expect(listing.statusCode).toBe(200);expect(listing.json().items.length).toBeLessThanOrEqual(20);
  expect(listing.body).not.toMatch(/password|scrypt|token|csrf/i);
  const audit=await h.get('/api/users/'+target.id+'/audit',h.admin);expect(audit.json().items[0].action).toBe('CREATED');expect(audit.body).not.toMatch(/password_hash|scrypt|token|csrf/i);
  expect((await h.app.inject({url:'/api/users'})).statusCode).toBe(401);
  expect((await h.app.inject({method:'PATCH',url:'/api/users/'+target.id,headers:{origin:h.origin,cookie:h.admin.cookie},payload:profile()})).statusCode).toBe(403);
  expect((await h.app.inject({method:'PATCH',url:'/api/users/'+target.id,headers:{origin:'https://invalid.example',cookie:h.admin.cookie,'x-csrf-token':h.admin.csrf},payload:profile()})).statusCode).toBe(403);
  evidence.permissionsAndSecrecy='comprobado';
 });
 it('nombre conserva sesión; rol y activación revocan todas las sesiones',async()=>{
  const target=await created(),a=(await h.login(target.username)).session!,b=(await h.login(target.username)).session!;
  const renamed=await h.request('PATCH','/api/users/'+target.id,{...profile(),displayName:'Nombre actualizado'},h.admin);
  expect(renamed.statusCode).toBe(200);expect((await h.get('/api/session',a)).statusCode).toBe(200);
  expect((await patch(target.id,'OPERATIONS')).statusCode).toBe(200);
  for(const session of [a,b])expect((await h.get('/api/session',session)).statusCode).toBe(401);
  const changed=(await h.login(target.username)).session!;expect(changed.role).toBe('OPERATIONS');
  expect((await patch(target.id,'OPERATIONS',false)).statusCode).toBe(200);
  expect((await h.get('/api/session',changed)).statusCode).toBe(401);expect((await h.login(target.username)).response.statusCode).toBe(401);
  expect((await patch(target.id,'OPERATIONS',true)).statusCode).toBe(200);
  expect((await h.get('/api/session',changed)).statusCode).toBe(401);expect((await h.login(target.username)).response.statusCode).toBe(200);
  evidence.roleAndActivationRevocation='comprobado';
 });
 it('restablece scrypt con sal nueva, revoca sesiones y no guarda contraseña ni huella rápida',async()=>{
  const target=await created(),session=(await h.login(target.username)).session!;
  const password=randomUUID()+randomUUID(),before=(await h.owner.query('SELECT password_hash FROM p12.users WHERE id=$1',[target.id])).rows[0].password_hash;
  const response=await h.request('POST','/api/users/'+target.id+'/password',{password},h.admin);
  expect(response.statusCode).toBe(200);expect((await h.get('/api/session',session)).statusCode).toBe(401);
  expect((await h.login(target.username)).response.statusCode).toBe(401);expect((await h.login(target.username,password)).response.statusCode).toBe(200);
  const after=(await h.owner.query('SELECT password_hash FROM p12.users WHERE id=$1',[target.id])).rows[0].password_hash;
  expect(after).toMatch(/^scrypt\$131072\$8\$1\$/);expect(after).not.toBe(before);
  const audit=(await h.get('/api/users/'+target.id+'/audit',h.admin)).json().items.find((x:{action:string})=>x.action==='PASSWORD_RESET');
  expect(audit.before).toBeNull();expect(audit.after).toBeNull();
  const ops=(await h.owner.query('SELECT response::text,fingerprint FROM p12.operations WHERE actor_id=$1',[h.admin.id])).rows;
  expect(JSON.stringify(ops)).not.toContain(password);expect(JSON.stringify(audit)).not.toContain(password);
  evidence.passwordReset='scrypt N=131072 r=8 p=1; sal renovada; sesiones revocadas; sin secreto en auditoría u operaciones';
 });
 it('fallo de auditoría revierte perfil, hash y revocaciones en la misma transacción',async()=>{
  const target=await created(),session=(await h.login(target.username)).session!;
  const before=(await h.owner.query('SELECT role,password_hash FROM p12.users WHERE id=$1',[target.id])).rows[0];
  await h.owner.query("CREATE FUNCTION p12.d3_fail_access() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.user_id='"+target.id+"'::uuid THEN RAISE EXCEPTION 'fallo ficticio'; END IF; RETURN NEW; END $$");
  await h.owner.query('CREATE TRIGGER d3_fail_access BEFORE INSERT ON p12.access_audit FOR EACH ROW EXECUTE FUNCTION p12.d3_fail_access()');
  try{
   expect((await patch(target.id,'OPERATIONS')).statusCode).toBe(500);
   expect((await h.request('POST','/api/users/'+target.id+'/password',{password:randomUUID()},h.admin)).statusCode).toBe(500);
   expect((await h.owner.query('SELECT role,password_hash FROM p12.users WHERE id=$1',[target.id])).rows[0]).toEqual(before);
   expect((await h.get('/api/session',session)).statusCode).toBe(200);
  }finally{await h.owner.query('DROP TRIGGER d3_fail_access ON p12.access_audit');await h.owner.query('DROP FUNCTION p12.d3_fail_access()');}
  evidence.accessRollback='perfil, hash y sesión conservados; trigger retirado';
 });
 it('revocación tras esperar stock impide confirmar y también impide replay antiguo',async()=>{
  const target=await created(),session=(await h.login(target.username)).session!,p=await h.product(),r=await h.reserve([{productId:p.id,quantity:2}],session);
  const gate=await h.owner.connect(),key=randomUUID();let request:ReturnType<typeof h.request>|undefined;
  try{
   await gate.query('BEGIN');await gate.query('SELECT * FROM p12.stock WHERE product_id=$1 FOR UPDATE',[p.id]);
   request=h.request('POST','/api/reservations/'+r.id+'/confirm',{reason:'Revocación durante espera'},session,key);
   const observed=await h.waits(1);expect((await patch(target.id,'OPERATIONS')).statusCode).toBe(200);
   evidence.inFlightRevocation={waits:observed};
  }finally{await gate.query('ROLLBACK');gate.release();}
  expect((await request!).statusCode).toBe(401);
  expect(await h.balance(p.id)).toMatchObject({physical:10,reserved:2,movements:1});
  expect((await h.pool.query('SELECT * FROM p12.operations WHERE actor_id=$1 AND key=$2',[target.id,key])).rowCount).toBe(0);
  // Administración libera la reserva de la cuenta sin sesión.
  expect((await h.request('POST','/api/reservations/'+r.id+'/cancel',{reason:'Liberación ficticia'},h.admin)).statusCode).toBe(200);
  const ops=await h.fixture('OPERATIONS'),p2=await h.product(),replayKey=randomUUID();
  expect((await h.request('POST','/api/movements/'+p2.movementId+'/compensate',{reason:'Corrección ficticia'},ops,replayKey)).statusCode).toBe(201);
  expect((await patch(ops.id,'SALES')).statusCode).toBe(200);
  expect((await h.request('POST','/api/movements/'+p2.movementId+'/compensate',{reason:'Corrección ficticia'},ops,replayKey)).statusCode).toBe(401);
 });
 it('contraseña revocada durante espera de usuario no conserva autorización con snapshot anterior',async()=>{
  const target=await created(),actor=(await h.login(target.username)).session!,p=await h.product(),r=await h.reserve([{productId:p.id,quantity:2}],actor);
  const gate=await h.owner.connect();let request:ReturnType<typeof h.request>|undefined;
  try{
   await gate.query('BEGIN');
   await gate.query('UPDATE p12.users SET password_hash=$2 WHERE id=$1',[target.id,await hashPassword(randomUUID())]);
   await gate.query('DELETE FROM p12.sessions WHERE user_id=$1',[target.id]);
   request=h.request('POST','/api/reservations/'+r.id+'/confirm',{reason:'Esperar revocación de contraseña'},actor);
   const observed=await h.waits(1);await gate.query('COMMIT');
   expect((await request).statusCode).toBe(401);evidence.passwordLockSnapshot={waits:observed,status:401};
  }finally{await gate.query('ROLLBACK');gate.release();if(request)await Promise.allSettled([request]);}
  expect(await h.balance(p.id)).toMatchObject({physical:10,reserved:2,movements:1});
  await h.request('POST','/api/reservations/'+r.id+'/cancel',{reason:'Liberación ficticia'},h.admin);
 });
 it('login con contraseña antigua espera el cambio y no crea sesión nueva tras el restablecimiento',async()=>{
  const target=await created(),gate=await h.owner.connect();let request:ReturnType<typeof h.login>|undefined;
  try{
   await gate.query('BEGIN');await gate.query('UPDATE p12.users SET password_hash=$2 WHERE id=$1',[target.id,await hashPassword(randomUUID())]);
   request=h.login(target.username);const observed=await h.waits(1);await gate.query('COMMIT');
   expect((await request).response.statusCode).toBe(401);evidence.loginResetRace={waits:observed,status:401};
  }finally{await gate.query('ROLLBACK');gate.release();if(request)await Promise.allSettled([request]);}
  expect((await h.pool.query('SELECT * FROM p12.sessions WHERE user_id=$1',[target.id])).rowCount).toBe(0);
 });
 it('autocambio de rol devuelve revocación y requiere nuevo login',async()=>{
  const actor=await h.fixture('ADMIN'),response=await patch(actor.id,'SALES',true,actor);
  expect(response.statusCode).toBe(200);expect(response.json().sessionRevoked).toBe(true);
  expect((await h.get('/api/session',actor)).statusCode).toBe(401);evidence.selfRevocation='comprobado';
 });
 it('dos instancias compiten por quitar los dos únicos administradores; conserva exactamente uno',async()=>{
  for(let turn=0;turn<2;turn++){
   const a=await h.fixture('ADMIN'),b=await h.fixture('ADMIN');
   const previous=(await h.owner.query("SELECT id,role,active FROM p12.users WHERE role='ADMIN' AND active AND id<>ALL($1::uuid[])",[[a.id,b.id]])).rows;
   const pool2=createPool(h.raw,h.name+'-second'),app2=await buildApp(h.config,pool2),gate=await h.owner.connect();
   const requests:ReturnType<typeof h.request>[]=[];
   try{
    await h.owner.query('UPDATE p12.users SET active=false WHERE id=ANY($1::uuid[])',[previous.map(x=>x.id)]);
    await gate.query('BEGIN');await gate.query('SELECT pg_advisory_xact_lock(12003,1)');
    const actors:TestSession[]=turn?[b,a]:[a,b];
    requests.push(h.request('PATCH','/api/users/'+actors[0]!.id,profile('SALES'),actors[0]!));
    await h.waits(1,[h.name,h.name+'-second']);
    requests.push(h.request('PATCH','/api/users/'+actors[1]!.id,profile('ADMIN',false),actors[1]!,randomUUID(),app2));
    const waits=await h.waits(2,[h.name,h.name+'-second']);expect(waits.every(x=>x.access_guard)).toBe(true);
    await gate.query('COMMIT');
    const responses=await Promise.all(requests);expect(responses.map(x=>x.statusCode).sort()).toEqual([200,409]);
    expect(responses.find(x=>x.statusCode===409)!.json().error.code).toBe('LAST_ACTIVE_ADMIN');
    const count=(await h.owner.query("SELECT count(*)::int AS n FROM p12.users WHERE role='ADMIN' AND active")).rows[0].n;expect(count).toBe(1);
    evidence['lastAdmin'+turn]={instances:[h.name,h.name+'-second'],waits,status:responses.map(x=>x.statusCode),remaining:count};
   }finally{
    await gate.query('ROLLBACK');gate.release();await Promise.allSettled(requests);
    for(const user of previous)await h.owner.query('UPDATE p12.users SET role=$2,active=$3 WHERE id=$1',[user.id,user.role,user.active]);
    await h.owner.query('UPDATE p12.users SET active=false WHERE id=ANY($1::uuid[])',[[a.id,b.id]]);
    await app2.close();await pool2.end();
   }
  }
 });
 it('rol de ejecución no borra usuarios ni cambia username; auditoría inmutable',async()=>{
  await expect(h.pool.query('DELETE FROM p12.users WHERE false')).rejects.toMatchObject({code:'42501'});
  await expect(h.pool.query('UPDATE p12.users SET username=username WHERE false')).rejects.toMatchObject({code:'42501'});
  await expect(h.pool.query('UPDATE p12.access_audit SET id=id WHERE false')).rejects.toMatchObject({code:'42501'});
  await expect(h.pool.query('DELETE FROM p12.access_audit WHERE false')).rejects.toMatchObject({code:'42501'});
  evidence.runtimePermissions='comprobado';
 });
});
