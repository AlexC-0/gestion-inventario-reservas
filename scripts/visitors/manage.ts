import { parseEnv } from 'node:util';
import { readFileSync } from 'node:fs';
import { readVisitorConfig, visitorPools } from '../../apps/api/src/visitors/config.js';
import { verifyVisitorDatabase } from '../../apps/api/src/visitors/identity.js';
import { reconcile, assertReconciled, reconciliationSummary } from '../../apps/api/src/reconciliation.js';
import { provision } from './bootstrap.js';
import { migrateVisitors, seedVisitors } from './migrate.js';

async function main() {
  const [action,purpose,target]=process.argv.slice(2);
  if(purpose!=='demo' && purpose!=='trial') throw new Error('Finalidad no válida.');
  const config=readVisitorConfig(purpose);
  const check=action==='check';
  const password=check?undefined:parseEnv(readFileSync('.local/visitors/'+purpose+'.owner.env','utf8')).VISITOR_OWNER_PASSWORD;
  if(!check && (!password || !/^[0-9a-f]{64}$/.test(password))) throw new Error('Configuración de migración inválida.');
  if(action==='restore' && (!target || !config.databases.includes(target))) throw new Error('Indica una base de demostración exacta.');
  if(action==='bootstrap' || action==='prepare') await provision(config,password!);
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
  console.error('Preparación interrumpida.',error.code??'',error.message);
  process.exitCode=1;
});
