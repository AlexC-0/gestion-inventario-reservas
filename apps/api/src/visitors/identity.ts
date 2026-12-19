import type { Pool, PoolClient } from 'pg';
import type { VisitorConfig } from './config.js';

type Connection = Pool | PoolClient;

// La conexión y la función de restauración aplican el mismo predicado.
// En Compose los parámetros son la finalidad y el identificador de instalación.
export function serverPredicate(config:VisitorConfig) {
  if(config.hosted) {
    const {endpoint}=config.hosted;
    if(!/^ep-[a-z0-9-]+$/.test(endpoint)) throw new Error('Identidad de Neon no válida.');
    // Un endpoint de una rama clonada tiene otro identificador, aun con los mismos OID.
    // El contexto postmaster excluye valores definidos por la sesión.
    return `current_setting('server_version_num')::integer / 10000=18 AND NOT pg_is_in_recovery()
      AND EXISTS (SELECT FROM pg_catalog.pg_settings WHERE name='neon.endpoint_id'
        AND context='postmaster' AND setting='${endpoint}')`;
  }
  if(!config.container) return "inet_server_port()=55432 AND inet_server_addr()='127.0.0.1'::inet";
  return `inet_server_port()=5432 AND current_setting('server_version_num')::integer / 10000=18
    AND inet_server_addr() <<= ANY(ARRAY['10.0.0.0/8','172.16.0.0/12','192.168.0.0/16']::inet[])
    AND inet_client_addr() <<= ANY(ARRAY['10.0.0.0/8','172.16.0.0/12','192.168.0.0/16']::inet[])
    AND current_setting('cluster_name')='inventory-'||$1::text
    AND EXISTS (SELECT FROM pg_database cluster_db WHERE cluster_db.datname='postgres'
      AND pg_get_userbyid(cluster_db.datdba)='inventory_bootstrap'
      AND shobj_description(cluster_db.oid,'pg_database')='inventory:compose:'||$1::text||':'||$2::text)`;
}

export function serverParameters(config:VisitorConfig) {
  return config.container?[config.purpose,config.installation]:[];
}

export async function verifyDestination(db:Connection, config:VisitorConfig, database:string, owner=false) {
  const {rows:[row]}=await db.query(`
    SELECT d.datname, d.oid, pg_get_userbyid(d.datdba) AS owner, current_user AS actor,
      shobj_description(d.oid,'pg_database') AS marker,
      shobj_description(r.oid,'pg_authid') AS role_marker,
      (${serverPredicate(config)}) AS authorized_server,
      r.rolsuper OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication OR r.rolbypassrls
      OR EXISTS(SELECT FROM pg_auth_members WHERE member=r.oid) AS privileged,
      has_database_privilege(d.oid,'CREATE,TEMP') AS can_create
    FROM pg_database d JOIN pg_roles r ON r.rolname=session_user
    WHERE d.datname=current_database() AND session_user=current_user`,serverParameters(config));
  if(!row || !row.authorized_server ||
     !config.databases.includes(database) || row.datname!==database || row.owner!==config.owner ||
     row.actor!==(owner?config.owner:config.runtime) || row.marker!==config.marker ||
     row.role_marker!==config.marker || row.privileged || (!owner && row.can_create))
    throw new Error('Destino, propiedad o rol de visitantes incorrecto.');
  return row.oid as number;
}

export async function verifyVisitorDatabase(db:Connection, config:VisitorConfig, database:string, owner=false, ready=true) {
  const oid=await verifyDestination(db,config,database,owner);
  const marker=await db.query(`SELECT i.*, pg_get_userbyid(n.nspowner) AS schema_owner
    FROM p12.resource_identity i CROSS JOIN pg_namespace n WHERE n.nspname='p12'`);
  const row=marker.rows[0];
  if(marker.rowCount!==1 || row.project!=='inventory' || row.database_name!==database ||
     row.database_oid!==oid || row.purpose!==config.purpose || row.installation!==config.installation ||
     row.schema_owner!==config.owner || row.version!==1 || (ready && !row.ready))
    throw new Error('El escenario no está preparado o su identidad no coincide.');
  if(owner) return row;
  const unsafe=await db.query(`SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname IN ('p12','visitor') AND c.relkind='r' AND (
      pg_get_userbyid(c.relowner)<>$1 OR has_schema_privilege(n.oid,'CREATE')
      OR has_table_privilege(c.oid,'DELETE,TRUNCATE,TRIGGER')
      OR (c.relname NOT IN ('stock','reservations','operations','users') AND has_any_column_privilege(c.oid,'UPDATE'))
      OR (c.relname NOT IN ('operations','reservations','reservation_lines','reservation_events','movements')
          AND has_any_column_privilege(c.oid,'INSERT'))
      OR (c.relname IN ('operations','reservations','stock','users') AND EXISTS (
        SELECT FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped
        AND has_column_privilege(c.oid,a.attnum,'UPDATE')
        AND NOT (c.relname='stock' AND a.attname IN ('physical','reserved')
          OR c.relname='operations' AND a.attname='response'
          OR c.relname='users' AND a.attname='lock_guard'
          OR c.relname='reservations' AND a.attname IN ('status','cancelled_by','cancelled_at','cancel_reason','confirmed_by','confirmed_at','confirm_reason')))))`,[config.owner]);
  if(unsafe.rowCount) throw new Error('Privilegios de visitantes excesivos.');
  return row;
}
