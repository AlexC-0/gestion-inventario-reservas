import { createPool } from '../apps/api/src/db.js';
import { required } from '../apps/api/src/config.js';
import { inspectUrl } from './migration.js';
import { seed } from './seed-data.js';
const migration=required('MIGRATION_DATABASE_URL'),runtime=required('DATABASE_URL');
inspectUrl(migration,'p12_dev');inspectUrl(runtime,'p12_dev');
const owner=createPool(migration),app=createPool(runtime);
try {await seed(owner,app);} finally {await owner.end();await app.end();}
