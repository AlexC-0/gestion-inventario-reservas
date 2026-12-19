import type { Pool, PoolClient } from 'pg';
import type { VisitorConfig } from './config.js';

type Connection = Pool | PoolClient;

export async function verifyDestination(db:Connection, config:VisitorConfig, database:string, owner=false) {
  const {rows:[row]}=await db.query(`
    SELECT d.datname, d.oid, pg_get_userbyid(d.datdba) AS owner, current_user AS actor,
      shobj_description(d.oid,'pg_database') AS marker,
      shobj_description(r.oid,'pg_authid') AS role_marker,
      inet_server_addr()='127.0.0.1'::inet AS local, inet_server_port() AS port,
      r.rolsuper OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication OR r.rolbypassrls
      OR EXISTS(SELECT FROM pg_auth_members WHERE member=r.oid) AS privileged,
      has_database_privilege(d.oid,'CREATE,TEMP') AS can_create
    FROM pg_database d JOIN pg_roles r ON r.rolname=session_user
    WHERE d.datname=current_database() AND session_user=current_user`);
  if(!row || !row.local || row.port!==55432 ||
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
