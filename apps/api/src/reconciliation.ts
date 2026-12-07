import type { Pool } from 'pg';
export interface ReconciliationRow {
  product_id:string;sku:string;physical:string;reserved:string;available:string;
  physical_ledger:string;active_reserved:string;reconciled:boolean;
}
export async function reconcile(pool:Pool,sql:string):Promise<ReconciliationRow[]> {
  const client=await pool.connect();
  try{
    const result=await client.query(sql);
    const batches=result as unknown as {rows:Record<string,unknown>[]}[];
    return batches.flatMap(batch=>batch.rows).filter(row=>'reconciled' in row) as unknown as ReconciliationRow[];
  }catch(error){await client.query('ROLLBACK');throw error;}
  finally{client.release();}
}
export function assertReconciled(rows:ReconciliationRow[]) {
  const differences=rows.filter(row=>!row.reconciled);
  if(differences.length)throw new Error('Diferencias de conciliación: '+differences.map(row=>row.sku).join(', '));
}
