import { createPool } from '../apps/api/src/db.js';
import { required } from '../apps/api/src/config.js';
import { migrate } from './migration.js';
import { guardTestDatabase } from './test-database.js';
import { seed } from './seed-data.js';
const ownerUrl=required('TEST_MIGRATION_DATABASE_URL'),runtimeUrl=required('TEST_DATABASE_URL');
await migrate(ownerUrl,'p12_test');
const owner=createPool(ownerUrl),runtime=createPool(runtimeUrl);
try {await guardTestDatabase(runtime,runtimeUrl);await seed(owner,runtime);} finally {await owner.end();await runtime.end();}
