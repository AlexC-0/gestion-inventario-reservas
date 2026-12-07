import { readFile } from 'node:fs/promises';
import { createPool } from '../apps/api/src/db.js';
import { reconcile,assertReconciled,reconciliationSummary } from '../apps/api/src/reconciliation.js';
import { required } from '../apps/api/src/config.js';
import { inspectUrl } from './migration.js';
const raw=required('DATABASE_URL');inspectUrl(raw,'p12_dev');
const pool=createPool(raw);
try {
 const rows=await reconcile(pool,await readFile('sql/reconcile.sql','utf8'));
 console.log(JSON.stringify({database:'p12_dev',summary:reconciliationSummary(rows),balances:rows.filter(row=>row.kind==='BALANCE'),differences:rows.filter(row=>!row.reconciled)}));
 assertReconciled(rows);
}finally{await pool.end();}
