import { readFileSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import type { VisitorConfig } from '../../apps/api/src/visitors/config.js';
import { serverPredicate, verifyDestination, verifyVisitorDatabase } from '../../apps/api/src/visitors/identity.js';
import { createProductWithInitialMovement } from '../../apps/api/src/inventory/service.js';
import { transaction } from '../../apps/api/src/db.js';

// SHA-256 de cada archivo de apps/api/migrations, UTF-8 con CRLF normalizado a LF.
const sources=[
  ['1796634000000_inventory.sql','c3ab448c1bf81b6873fc324b54be62427eeaad9d0296c6302d1f519386799f5f'],
  ['1796648400000_reservations.sql','6bbc59c110b7d37f21c26f1641c75a891634a32cb24c4e2a92ea0641cd129cf8'],
  ['1796655600000_confirmation_access.sql','f9f9a1dea4fdf85a80d5c724bab287c461c919695839e1aef0b65ccc463732e3'],
] as const;

function domainSchema() {
  return sources.map(([file,expected],index)=>{
    const source=readFileSync('apps/api/migrations/'+file,'utf8').replaceAll('\r\n','\n');
    if(createHash('sha256').update(source).digest('hex')!==expected)
      throw new Error('Revisar compatibilidad de '+file);
    // Solo DDL de dominio. El marcador y los permisos tienen una migración independiente.
    const start=index===0?'CREATE TABLE p12.users':'-- Up Migration';
    return source.slice(source.indexOf(start),source.indexOf('-- Down Migration')).replace(/^GRANT .*;$/gm,'');
  }).join('\n');
}

export async function migrateVisitors(pool:Pool, config:VisitorConfig, database:string) {
  await transaction(pool,async client=>{
    await client.query('SELECT pg_advisory_xact_lock(64310,1)');
    const oid=await verifyDestination(client,config,database,true);
    const schema=domainSchema();
    const cycle=`CREATE OR REPLACE FUNCTION visitor.server_matches(text,text) RETURNS boolean
      LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$ SELECT ${serverPredicate(config)} $$;
      REVOKE ALL ON FUNCTION visitor.server_matches(text,text) FROM PUBLIC;
      `+readFileSync('apps/api/visitor-migrations/1797724801000_cycle.sql','utf8').replaceAll('visitor_runtime',config.runtime);
    if((await client.query("SELECT to_regclass('p12.resource_identity') AS id")).rows[0].id) {
      await verifyVisitorDatabase(client,config,database,true,false);
      await client.query(cycle);
      return;
    }
    if((await client.query(`SELECT FROM pg_namespace WHERE nspname NOT LIKE 'pg_%'
          AND nspname NOT IN ('information_schema','public')
          UNION ALL SELECT FROM pg_class WHERE relnamespace='public'::regnamespace`)).rowCount)
      throw new Error('La base de visitantes ya contiene objetos sin identificar.');
    await client.query('REVOKE ALL ON SCHEMA public FROM PUBLIC; CREATE SCHEMA p12;');
    await client.query(schema);
    const sql=readFileSync('apps/api/visitor-migrations/1797724800000_visitors.sql','utf8');
    await client.query(sql.replaceAll('visitor_runtime',config.runtime));
    await client.query(cycle);
    await client.query(`INSERT INTO p12.resource_identity(project,database_name,database_oid,purpose,installation,version)
        VALUES('inventory',$1,$2,$3,$4,1)`,[database,oid,config.purpose,config.installation]);
    await verifyVisitorDatabase(client,config,database,true,false);
  });
}

const catalog=[
  ['ALM-CAJA-40L','Caja apilable de 40 L',10],
  ['ALM-ESTANTE-90','Estante metálico de 90 cm',2],
  ['EMB-CINTA-48','Cinta de embalaje de 48 mm',36],
  ['EMB-SOBRE-A4','Sobre acolchado A4',60],
  ['ETQ-ROLLO-100','Rollo de 100 etiquetas térmicas',8],
  ['SEG-GUANTE-M','Guantes de protección · talla M',1],
] as const;

export async function seedVisitors(pool:Pool, config:VisitorConfig, database:string) {
  await transaction(pool,async client=>{
    await client.query('SELECT pg_advisory_xact_lock(64310,1)');
    const identity=await verifyVisitorDatabase(client,config,database,true,false);
    if(identity.ready) return;
    if((await client.query('SELECT FROM p12.users UNION ALL SELECT FROM p12.products')).rowCount)
      throw new Error('Hay actividad sin inicialización completa.');
    const actor=randomUUID();
    await client.query(`INSERT INTO p12.users(id,username,display_name,role,password_hash)
      VALUES($1,'almacen','Almacén','OPERATIONS','!')`,[actor]);
    for(const [sku,name,quantity] of catalog) {
      await createProductWithInitialMovement(client,actor,{sku,name,reason:'Alta de catálogo'},'initial:'+sku,
        {type:'IN',quantity,reason:'Recepción inicial'});
    }
    await client.query(`
      INSERT INTO visitor.initial_users SELECT * FROM p12.users;
      INSERT INTO visitor.initial_products SELECT * FROM p12.products;
      INSERT INTO visitor.initial_stock SELECT * FROM p12.stock;
      INSERT INTO visitor.initial_operations SELECT * FROM p12.operations;
      INSERT INTO visitor.initial_movements SELECT * FROM p12.movements;
      INSERT INTO visitor.initial_catalog SELECT * FROM p12.catalog_audit;
      UPDATE p12.resource_identity SET ready=true`);
  });
}
