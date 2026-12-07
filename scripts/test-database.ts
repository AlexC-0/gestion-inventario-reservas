import type { Pool } from 'pg';
import { inspectUrl } from './migration.js';
export async function guardTestDatabase(pool:Pool,raw:string) {
  inspectUrl(raw,'p12_test');
  if(raw===process.env.DATABASE_URL) throw new Error('Pruebas apuntan a desarrollo');
  const id=(await pool.query("SELECT current_database() AS database,current_user AS actor,project,purpose,database_name FROM p12.resource_identity")).rows;
  if(id.length!==1||id[0].database!=='p12_test'||id[0].database_name!=='p12_test'||id[0].project!=='P12'||id[0].purpose!=='test')
    throw new Error('Identidad real de base de pruebas no reconocida');
}
