import { ownerPassword } from './credentials.js';
import { readFileSync } from 'node:fs';
import { readVisitorConfig, visitorPools } from '../../apps/api/src/visitors/config.js';
import { verifyVisitorDatabase } from '../../apps/api/src/visitors/identity.js';
import { reconcile, assertReconciled, reconciliationSummary } from '../../apps/api/src/reconciliation.js';
import { provision } from './bootstrap.js';
import { provisionHosted } from './hosted-bootstrap.js';
import { migrateVisitors, seedVisitors } from './migrate.js';

async function main() {
  const [action,purpose,target]=process.argv.slice(2);
  if(purpose!=='demo' && purpose!=='trial') throw new Error('Finalidad no válida.');
  const config=readVisitorConfig(purpose);
  const check=action==='check';
  const password=check?undefined:ownerPassword(config);
  if(action==='restore' && (!target || !config.databases.includes(target))) throw new Error('Indica una base de demostración exacta.');
  if(action==='bootstrap' || action==='prepare') {
    if(config.hosted) {
      if(action==='bootstrap') await provisionHosted(config,password!);
    } else await provision(config,password!);
  }
  const pools=visitorPools(config,password);
  try {
    for(const [index,pool] of pools.entries()) {
      const database=config.databases[index]!;
      if(action==='restore' && target!==database) continue;
      switch(action) {
        case 'bootstrap': break;
        case 'migrate': await migrateVisitors(pool,config,database); break;
        case 'prepare': await migrateVisitors(pool,config,database); await seedVisitors(pool,config,database); break;
        case 'seed': await seedVisitors(pool,config,database); break;
        case 'restore':
          await verifyVisitorDatabase(pool,config,database,true);
          await pool.query("SELECT visitor.cycle('restore',NULL,NULL,NULL,NULL)");
          break;
        case 'check': {
          await verifyVisitorDatabase(pool,config,database);
          const rows=await reconcile(pool,readFileSync('sql/reconcile.sql','utf8'));
          assertReconciled(rows);
          console.log(database,reconciliationSummary(rows));
          continue;
        }
        default: throw new Error('Acción no reconocida.');
      }
      console.log(database+' · '+action+' correcto');
    }
  } finally { await Promise.all(pools.map(pool=>pool.end())); }
}

main().catch(error=>{
  if(process.env.VISITOR_PLATFORM==='hosted') {
    const code=typeof error.code==='string' && /^[A-Z0-9_]{2,45}$/.test(error.code)?error.code:'';
    console.error('Preparación de alojamiento interrumpida. Comprueba el destino, la identidad y los permisos.',code);
  } else console.error('Preparación interrumpida.',error.code??'',error.message);
  process.exitCode=1;
});
