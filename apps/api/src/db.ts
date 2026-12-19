import pg, { type Pool, type PoolClient } from 'pg';
import { pgCode } from './errors.js';
export function createPool(connectionString: string, applicationName = 'p12-api'): Pool {
  return new pg.Pool({ connectionString, max: 16, application_name: applicationName, connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 10000, statement_timeout: 15000 });
}
// Una visita ya tiene una transacción abierta que mantiene el bloqueo de su sesión.
export type Database = Pool | PoolClient;
export async function transaction<T>(pool: Database, action: (client: PoolClient) => Promise<T>): Promise<T> {
  if ('release' in pool) return action(pool);
  for (let attempt=0; ; attempt++) {
    const client = await pool.connect();
    let discard=false;
    try {
      await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
      await client.query("SET LOCAL lock_timeout='3s'");
      const result = await action(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      try { await client.query('ROLLBACK'); }
      catch { discard=true; throw error; }
      if (attempt<2 && ['40P01','40001'].includes(pgCode(error) ?? '')) continue;
      throw error;
    } finally { client.release(discard); }
  }
}
