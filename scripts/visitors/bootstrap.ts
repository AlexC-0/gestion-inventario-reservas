import pg from 'pg';
import { readFileSync, realpathSync } from 'node:fs';
import { parseEnv } from 'node:util';
import type { VisitorConfig } from '../../apps/api/src/visitors/config.js';

export async function provision(config:VisitorConfig, ownerPassword:string) {
  const password=parseEnv(readFileSync('.env','utf8')).P12_BOOTSTRAP_PASSWORD;
  if(!password) throw new Error('Falta el acceso local de aprovisionamiento.');
  const client=new pg.Client({host:'127.0.0.1',port:55432,user:'p12_bootstrap',database:'postgres',password});
  await client.connect();
  try {
    const {rows:[id]}=await client.query(`SELECT current_user,inet_server_port() AS port,
        current_setting('data_directory') AS directory,inet_server_addr()='127.0.0.1'::inet AS local`);
    if(id.current_user!=='p12_bootstrap' || id.port!==55432 || !id.local ||
       realpathSync(id.directory)!==realpathSync('.local/pgdata'))
      throw new Error('Clúster de inventario no reconocido.');
    await client.query('SELECT pg_advisory_lock(64310,2)');
    const roles=[config.owner,config.runtime];
    const existing=await client.query(`SELECT rolname,shobj_description(oid,'pg_authid') AS marker,
        rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls OR NOT rolcanlogin
        OR EXISTS(SELECT FROM pg_auth_members WHERE member=r.oid) AS unsafe
        FROM pg_roles r WHERE rolname=ANY($1)`,[roles]);
    const databases=await client.query(`SELECT datname,pg_get_userbyid(datdba) AS owner,
        shobj_description(oid,'pg_database') AS marker FROM pg_database WHERE datname=ANY($1)`,[config.databases]);
    if(existing.rows.some(r=>r.marker!==config.marker || r.unsafe) ||
       databases.rows.some(d=>d.owner!==config.owner || d.marker!==config.marker))
      throw new Error('Destino ya ocupado o sin identidad de visitantes. Se conserva.');
    // Nombres fijos del perfil y secretos hexadecimales. Ninguna entrada HTTP llega al DDL.
    for(const role of roles) {
      if(existing.rows.some(r=>r.rolname===role)) continue;
      const secret=role===config.owner?ownerPassword:config.password;
      await client.query('BEGIN');
      await client.query(`CREATE ROLE ${role} LOGIN PASSWORD '${secret}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS`);
      await client.query(`COMMENT ON ROLE ${role} IS '${config.marker}'`);
      await client.query('COMMIT');
    }
    for(const database of config.databases) {
      if(databases.rows.some(d=>d.datname===database)) continue;
      await client.query(`CREATE DATABASE ${database} OWNER ${config.owner} TEMPLATE template0 ALLOW_CONNECTIONS false`);
      await client.query('BEGIN');
      await client.query(`REVOKE ALL ON DATABASE ${database} FROM PUBLIC`);
      await client.query(`GRANT CONNECT ON DATABASE ${database} TO ${config.runtime}`);
      await client.query(`COMMENT ON DATABASE ${database} IS '${config.marker}'`);
      await client.query(`ALTER DATABASE ${database} ALLOW_CONNECTIONS true`);
      await client.query('COMMIT');
    }
  } finally { await client.end(); }
}
