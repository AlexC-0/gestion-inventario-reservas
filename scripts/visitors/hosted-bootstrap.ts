import pg from 'pg';
import { names, type VisitorConfig } from '../../apps/api/src/visitors/config.js';
import { serverPredicate } from '../../apps/api/src/visitors/identity.js';
import { checkExisting } from './bootstrap.js';

export async function provisionHosted(config:VisitorConfig, ownerPassword:string) {
  const { VISITOR_ADMIN_USER:user, VISITOR_ADMIN_PASSWORD:password }=process.env;
  const target=names(config.purpose);
  if(!config.hosted || !/^[0-9a-f]{32}$/.test(config.installation) ||
      !['demo','trial'].includes(config.purpose) || config.marker!=='inventory:'+config.purpose+':'+config.installation ||
      !user || !password || new Set([password,ownerPassword,config.password]).size!==3 ||
      [target.owner,target.runtime].includes(user)) throw new Error('Aprovisionamiento administrado no válido.');

  const client=new pg.Client({...config.hosted.connection,user,password,database:'neondb',
    connectionTimeoutMillis:10000,statement_timeout:30000});
  await client.connect();
  try {
    const {rows:[server]}=await client.query(`SELECT (${serverPredicate(config)}) AS authorized,
      current_user AS actor, session_user AS login, current_database() AS database`);
    if(!server.authorized || server.actor!==user || server.login!==user || server.database!=='neondb')
      throw new Error('Destino administrado incorrecto.');
    await client.query('SELECT pg_advisory_lock(64310,2)');
    const {rows:roles}=await client.query(`SELECT rolname, shobj_description(oid,'pg_authid') AS marker,
        rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls OR NOT rolcanlogin
        OR EXISTS(SELECT FROM pg_auth_members WHERE member=r.oid) AS unsafe
      FROM pg_roles r WHERE rolname=ANY($1)`,[[target.owner,target.runtime]]);
    const {rows:databases}=await client.query(`SELECT datname,pg_get_userbyid(datdba) AS owner,
        shobj_description(oid,'pg_database') AS marker FROM pg_database WHERE datname=ANY($1)`,[target.databases]);
    if(roles.some(role=>role.unsafe || role.marker!==config.marker) ||
      databases.some(db=>db.owner!==target.owner || db.marker!==config.marker))
      throw new Error('Destino ocupado o de otra instalación.');
    await checkExisting(config,ownerPassword,databases.map(db=>db.datname));

    // En Neon los roles SQL se crean con permisos ordinarios. Las credenciales se
    // envían como parámetros y las sentencias de administración se mantienen en el servidor.
    for(const role of [target.owner,target.runtime]) {
      if(roles.some(existing=>existing.rolname===role)) continue;
      await client.query('BEGIN');
      const secret=role===target.owner?ownerPassword:config.password;
      await client.query("SELECT set_config('inventory.role_password',$1,true)",[secret]);
      await client.query(`DO $$ BEGIN
        EXECUTE format('CREATE ROLE %I LOGIN PASSWORD %L',
                       '${role}',current_setting('inventory.role_password'));
        EXCEPTION WHEN OTHERS THEN
          RAISE EXCEPTION 'No se pudo crear el rol de visitantes' USING ERRCODE=SQLSTATE;
      END $$`);
      await client.query(`COMMENT ON ROLE ${role} IS '${config.marker}'`);
      await client.query('COMMIT');
    }

    const missing=target.databases.filter(database=>!databases.some(db=>db.datname===database));
    if(!missing.length) return;
    // PostgreSQL requiere poder adoptar el rol para crear una base a su nombre.
    await client.query(`GRANT ${target.owner} TO CURRENT_USER WITH INHERIT FALSE, SET TRUE`);
    try {
      for(const database of missing) {
        await client.query(`CREATE DATABASE ${database} OWNER ${target.owner} TEMPLATE template0 ALLOW_CONNECTIONS false`);
        await client.query('BEGIN');
        await client.query(`SET LOCAL ROLE ${target.owner}`);
        await client.query(`REVOKE ALL ON DATABASE ${database} FROM PUBLIC`);
        await client.query(`GRANT CONNECT ON DATABASE ${database} TO ${target.runtime}`);
        await client.query(`COMMENT ON DATABASE ${database} IS '${config.marker}'`);
        await client.query(`ALTER DATABASE ${database} ALLOW_CONNECTIONS true`);
        await client.query('COMMIT');
      }
    } finally {
      // Conserva la opción de administración otorgada al crear el rol por SQL.
      await client.query('ROLLBACK');
      await client.query(`GRANT ${target.owner} TO CURRENT_USER WITH INHERIT FALSE, SET FALSE`);
    }
  } finally { await client.end(); }
}
