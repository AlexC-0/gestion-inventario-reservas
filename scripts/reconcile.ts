import { readFile } from 'node:fs/promises';
import { createPool } from '../apps/api/src/db.js';
import { required } from '../apps/api/src/config.js';
import { inspectUrl } from './migration.js';
const raw=required('DATABASE_URL');inspectUrl(raw,'p12_dev');
const pool=createPool(raw);
try {
  const client=await pool.connect();
  try {
    const result=await client.query(await readFile('sql/reconcile.sql','utf8'));
    for(const entry of result as unknown as {rows:unknown[]}[]) if(entry.rows.length) console.log(JSON.stringify(entry.rows));
  } finally {client.release();}
} finally {await pool.end();}
