import type { Pool } from 'pg';
import type { FastifyInstance } from 'fastify';
import { readFile } from 'node:fs/promises';
import { requireOperations } from './auth/session.js';
export interface BalanceRow {
 kind:'BALANCE';product_id:string;sku:string;physical:string;reserved:string;available:string;
 physical_ledger:string;active_reserved:string;reconciled:boolean;
}
export interface TraceDifference {
 kind:'TRACE';code:string;reference:string;product_id:string|null;sku:string;message:string;reconciled:false;
}
export type ReconciliationRow=BalanceRow|TraceDifference;
export async function reconcile(pool:Pool,sql:string):Promise<ReconciliationRow[]> {
 const client=await pool.connect();
 try{
  const result=await client.query(sql);
  const batches=result as unknown as {rows:Record<string,unknown>[]}[];
  return batches.flatMap(batch=>batch.rows).filter(row=>'reconciled' in row) as unknown as ReconciliationRow[];
 }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
}
export function assertReconciled(rows:ReconciliationRow[]) {
 const differences=rows.filter(row=>!row.reconciled);
 if(differences.length)throw new Error('Diferencias de conciliación: '+differences.map(row=>row.sku).join(', '));
}
export function reconciliationSummary(rows:ReconciliationRow[]) {
 return {products:rows.filter(row=>row.kind==='BALANCE').length,differences:rows.filter(row=>!row.reconciled).length,reconciled:rows.every(row=>row.reconciled)};
}
export async function reconciliationRoutes(app:FastifyInstance,pool:Pool) {
 const sql=await readFile(new URL('../../../sql/reconcile.sql',import.meta.url),'utf8');
 app.get('/api/reconciliation',async request=>{
  requireOperations(request.actor!);
  const rows=await reconcile(pool,sql);
  return {summary:reconciliationSummary(rows),balances:rows.filter(row=>row.kind==='BALANCE'),differences:rows.filter(row=>!row.reconciled)};
 });
}
