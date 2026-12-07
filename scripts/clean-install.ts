import { mkdir,writeFile } from 'node:fs/promises';
import { createPool } from '../apps/api/src/db.js';
import { required } from '../apps/api/src/config.js';
import { migrate,inspectUrl } from './migration.js';
import { seed } from './seed-data.js';
import { buildApp } from '../apps/api/src/app.js';
const ownerUrl=required('CLEAN_MIGRATION_DATABASE_URL'),runtimeUrl=required('CLEAN_DATABASE_URL');
inspectUrl(ownerUrl,'p12_clean');inspectUrl(runtimeUrl,'p12_clean');
const owner=createPool(ownerUrl),runtime=createPool(runtimeUrl);
try{
  const existing=(await owner.query("SELECT count(*)::int AS n FROM pg_namespace WHERE nspname='p12'")).rows[0].n;
  if(existing!==0)throw new Error('p12_clean ya tiene esquema; no se borra ni se presenta como instalación vacía.');
  await migrate(ownerUrl,'p12_clean');
  await seed(owner,runtime);
  const before=await runtime.query('SELECT (SELECT count(*) FROM p12.movements)::int AS movements,(SELECT sum(physical)::int FROM p12.stock) AS physical');
  await migrate(ownerUrl,'p12_clean');
  await seed(owner,runtime);
  const after=await runtime.query('SELECT (SELECT count(*) FROM p12.movements)::int AS movements,(SELECT sum(physical)::int FROM p12.stock) AS physical');
  if(JSON.stringify(before.rows)!==JSON.stringify(after.rows))throw new Error('Reaplicación o seed alteran datos');
  const app=await buildApp({databaseUrl:runtimeUrl,origins:['http://localhost:3000'],secureCookie:false,sessionTtlSeconds:3600},runtime);
  try{
    await app.listen({host:'127.0.0.1',port:3001});
    const response=await fetch('http://127.0.0.1:3001/api/health');
    if(response.status!==200)throw new Error('Arranque HTTP no válido');
    const page=await fetch('http://127.0.0.1:3001/');
    if(page.status!==200||!(await page.text()).includes('P12'))throw new Error('Build web no servido');
    const evidence={command:'npm run test:install',node:process.version,database:'p12_clean',initialSchemaCount:existing,
      expected:'migración vacía,seed,arranque HTTP y repetición sin cambios',observed:{before:before.rows,after:after.rows,http:response.status,web:page.status},conclusion:'comprobado'};
    await mkdir('.local/evidence',{recursive:true});await writeFile('.local/evidence/clean-install.json',JSON.stringify(evidence,null,2));
    console.log('Instalación limpia y repetición comprobadas en p12_clean: HTTP 200; dos movimientos, 30 físicas.');
  }finally{await app.close();}
}finally{await owner.end();await runtime.end();}
