import pg from 'pg';
import { readFileSync, realpathSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { visitorPools, type VisitorConfig } from '../../apps/api/src/visitors/config.js';
import { serverParameters, serverPredicate, verifyDestination, verifyVisitorDatabase } from '../../apps/api/src/visitors/identity.js';

export async function checkExisting(config:VisitorConfig, ownerPassword:string, databases:string[]) {
  const owners=visitorPools(config,ownerPassword),runtime=visitorPools(config,undefined,false);
  try {
    for(const database of databases) {
      const index=config.databases.indexOf(database);
      const pool=owners[index]!, web=runtime[index]!;
      await verifyDestination(pool,config,database,true);
      await verifyDestination(web,config,database);
      if((await pool.query("SELECT to_regclass('p12.resource_identity') AS id")).rows[0].id) {
        await verifyVisitorDatabase(pool,config,database,true,false);
        await verifyVisitorDatabase(web,config,database,false,false);
      } else if((await pool.query(`SELECT FROM pg_namespace WHERE nspname NOT LIKE 'pg_%'
              AND nspname NOT IN ('information_schema','public')
              UNION ALL SELECT FROM pg_class WHERE relnamespace='public'::regnamespace`)).rowCount) {
        throw new Error('Base de visitantes sin identidad reconocida.');
      }
    }
  } finally {await Promise.all([...owners,...runtime].map(pool=>pool.end()));}
}

export async function provision(config:VisitorConfig, ownerPassword:string) {
  if(config.hosted) throw new Error('El aprovisionamiento local exige un clúster local.');
  const password=config.container?readFileSync('/run/secrets/bootstrap','utf8').trim()
    :parseEnv(readFileSync('.env','utf8')).P12_BOOTSTRAP_PASSWORD;
  if(!password || (config.container && !/^[a-f0-9]{64}$/.test(password)))
    throw new Error('Falta el acceso de aprovisionamiento.');
  if(!/^[a-f0-9]{64}$/.test(ownerPassword) || new Set([password,ownerPassword,config.password]).size!==3)
    throw new Error('Credenciales de visitantes no válidas o repetidas.');
  const user=config.container?'inventory_bootstrap':'p12_bootstrap';
  const client=new pg.Client({...config.postgres,user,database:'postgres',password,connectionTimeoutMillis:5000,statement_timeout:30000});
  await client.connect();
  try {
    const {rows:[id]}=await client.query(`SELECT current_user,current_database() AS database,
        current_setting('data_directory') AS directory,(${serverPredicate(config)}) AS authorized_server`,serverParameters(config));
    if(id.current_user!==user || id.database!=='postgres' || !id.authorized_server ||
       (config.container?id.directory!=='/var/lib/postgresql/18/docker':realpathSync(id.directory)!==realpathSync('.local/pgdata')))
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
    await checkExisting(config,ownerPassword,databases.rows.map(d=>d.datname));
    // Los secretos viajan como parámetros y solo existen en esta transacción.
    for(const role of roles) {
      if(existing.rows.some(r=>r.rolname===role)) continue;
      const secret=role===config.owner?ownerPassword:config.password;
      await client.query('BEGIN');
      await client.query('SET LOCAL log_parameter_max_length=0; SET LOCAL log_parameter_max_length_on_error=0');
      await client.query("SELECT set_config('inventory.role_password',$1,true)",[secret]);
      await client.query(`DO $$ BEGIN
        EXECUTE format('CREATE ROLE %I LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS',
                       '${role}',current_setting('inventory.role_password'));
        EXCEPTION WHEN OTHERS THEN RAISE EXCEPTION 'No se pudo crear el rol de visitantes';
      END $$`);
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
