import pg from 'pg';
import { required } from '../apps/api/src/config.js';
const password=required('P12_BOOTSTRAP_PASSWORD');
const client=new pg.Client({host:'127.0.0.1',port:55432,user:'p12_bootstrap',password,database:'postgres'});
const literal=(s:string)=>"'"+s.replaceAll("'","''")+"'";
await client.connect();
try {
  const identity=(await client.query('SELECT current_user,inet_server_port() AS port')).rows[0];
  if(identity.current_user!=='p12_bootstrap' || identity.port!==55432 && identity.port!==5432)
    throw new Error('Servidor de aprovisionamiento no reconocido');
  for(const [role,key,options] of [
    ['p12_migrator','P12_MIGRATOR_PASSWORD','NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION'],
    ['p12_runtime','P12_RUNTIME_PASSWORD','NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION'],
  ]) {
    if(!(await client.query('SELECT 1 FROM pg_roles WHERE rolname=$1',[role])).rowCount)
      await client.query('CREATE ROLE '+role+' LOGIN PASSWORD '+literal(required(key!))+' '+options);
    // Nunca se altera una cuenta existente ni su contraseña.
  }
  for(const name of ['p12_dev','p12_test','p12_clean']) {
    const existing=(await client.query('SELECT pg_get_userbyid(datdba) AS owner FROM pg_database WHERE datname=$1',[name])).rows[0];
    if(existing && existing.owner!=='p12_migrator') throw new Error('Base existente con propietario distinto: '+name);
    if(!existing) await client.query('CREATE DATABASE '+name+' OWNER p12_migrator');
    await client.query('REVOKE ALL ON DATABASE '+name+' FROM PUBLIC');
    await client.query('GRANT CONNECT ON DATABASE '+name+' TO p12_migrator,p12_runtime');
  }
  console.log('Recursos de inventario verificados: p12_dev, p12_test, p12_clean; roles separados.');
} finally { await client.end(); }
