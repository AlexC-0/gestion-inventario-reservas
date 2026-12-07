import { readFile } from 'node:fs/promises';
import { createPool } from '../apps/api/src/db.js';
import { reconcile,assertReconciled } from '../apps/api/src/reconciliation.js';
import { required } from '../apps/api/src/config.js';
import { inspectUrl } from './migration.js';
const raw=required('DATABASE_URL');inspectUrl(raw,'p12_dev');
const pool=createPool(raw);
try {
  const rows=await reconcile(pool,await readFile('sql/reconcile.sql','utf8'));
  console.log(JSON.stringify({database:'p12_dev',products:rows.length,differences:rows.filter(row=>!row.reconciled),balances:rows}));
  assertReconciled(rows);
} finally {await pool.end();}
