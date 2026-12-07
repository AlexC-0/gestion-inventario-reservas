import { migrate } from './migration.js';
import { required } from '../apps/api/src/config.js';
await migrate(required('MIGRATION_DATABASE_URL'),'p12_dev');
