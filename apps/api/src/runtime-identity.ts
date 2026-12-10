import type { Pool } from 'pg';
export async function verifyRuntimeIdentity(pool:Pool) {
  const identity=await pool.query("SELECT current_database() AS database,current_user AS actor,r.rolsuper,r.rolcreatedb,r.rolcreaterole,pg_get_userbyid(n.nspowner) AS owner,pg_has_role(current_user,'p12_migrator','MEMBER') AS migration_member,has_table_privilege(current_user,'p12.movements','UPDATE,DELETE') AS ledger_write,has_table_privilege(current_user,'p12.catalog_audit','UPDATE,DELETE') AS audit_write FROM pg_roles r CROSS JOIN pg_namespace n WHERE r.rolname=current_user AND n.nspname='p12'");
  const row=identity.rows[0];
  const marker=(await pool.query('SELECT project,database_name,purpose FROM p12.resource_identity')).rows;
  if(!row||row.actor!=='p12_runtime'||row.rolsuper||row.rolcreatedb||row.rolcreaterole
    ||row.owner!=='p12_migrator'||row.migration_member||row.ledger_write||row.audit_write
    ||marker.length!==1||marker[0].project!=='P12'||marker[0].database_name!==row.database)
    throw new Error('Identidad o privilegios de ejecución de inventario incorrectos');
  for(const table of ['reservation_lines','reservation_events','access_audit']) {
    const permissions=(await pool.query('SELECT has_table_privilege(current_user,$1,\'UPDATE,DELETE\') AS mutable',['p12.'+table])).rows[0];
    if(permissions.mutable)throw new Error('Privilegios de historia de reservas incorrectos');
  }
  const headerPermissions=(await pool.query("SELECT has_table_privilege(current_user,'p12.reservations','DELETE') OR has_column_privilege(current_user,'p12.reservations','created_by','UPDATE') OR has_column_privilege(current_user,'p12.reservations','reason','UPDATE') AS mutable")).rows[0];
  if(headerPermissions.mutable)throw new Error('Privilegios de cabecera de reservas incorrectos');
  const users=(await pool.query("SELECT has_table_privilege(current_user,'p12.users','DELETE') OR has_column_privilege(current_user,'p12.users','username','UPDATE') OR has_column_privilege(current_user,'p12.users','id','UPDATE') AS mutable")).rows[0];
  if(users.mutable)throw new Error('Privilegios de identidad de usuarios incorrectos');
  return {database:row.database,actor:row.actor,purpose:marker[0].purpose};
}
