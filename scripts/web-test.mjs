import { chromium } from '@playwright/test';
import { expect } from '@playwright/test';
import { readFileSync,writeFileSync } from 'node:fs';
import run from './browser-scenario.mjs';
import { reservationWebFlow } from './browser-reservations.mjs';
const endpoint=process.env.P12_EXISTING_CDP_URL;
if(!endpoint)throw new Error('Indica P12_EXISTING_CDP_URL de una conexión existente autorizada. Este script no lanza navegadores.');
const url=new URL(endpoint);
if(!['127.0.0.1','localhost'].includes(url.hostname))throw new Error('CDP debe ser local');
const browser=await chromium.connectOverCDP(endpoint);
try{
  const pages=browser.contexts().flatMap(context=>context.pages());
  const candidates=pages.filter(page=>page.url().startsWith('http://localhost:3000/'));
  if(candidates.length!==1)throw new Error('Se exige una única pestaña Inventario y reservas ya abierta; no se crean ventanas ni pestañas');
  await expect(candidates[0]).toHaveTitle('Inventario y reservas');
  if(process.argv.includes('--reservations')){
    const setup=JSON.parse(readFileSync('.local/evidence/reservations/web-fixtures.json','utf8'));
    const credentials={sales:process.env.DEMO_SALES_PASSWORD,operations:process.env.DEMO_OPERATIONS_PASSWORD};
    if(!credentials.sales||!credentials.operations)throw new Error('Falta configuración local de demostración');
    const observed=await reservationWebFlow(candidates[0],setup,credentials);
    const evidence={command:'npm run test:web:reservations',database:'p12_dev',transport:'CDP existente',observed};
    writeFileSync('.local/evidence/reservations/browser-cli.json',JSON.stringify(evidence,null,2));
    console.log(JSON.stringify(evidence));
  }else console.log(JSON.stringify(await run(candidates[0],expect)));
}catch(error){console.error(error.message);process.exitCode=1;}
// Termina solo el cliente de prueba, sin enviar una orden de cierre al navegador existente.
process.exit(process.exitCode??0);
