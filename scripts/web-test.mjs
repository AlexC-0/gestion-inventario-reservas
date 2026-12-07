import { chromium } from '@playwright/test';
import { expect } from '@playwright/test';
import run from './browser-scenario.mjs';
const endpoint=process.env.P12_EXISTING_CDP_URL;
if(!endpoint)throw new Error('Indica P12_EXISTING_CDP_URL de una conexión existente autorizada. Este script no lanza navegadores.');
const url=new URL(endpoint);
if(!['127.0.0.1','localhost'].includes(url.hostname))throw new Error('CDP debe ser local');
const browser=await chromium.connectOverCDP(endpoint);
try{
  const pages=browser.contexts().flatMap(context=>context.pages());
  const candidates=pages.filter(page=>page.url().startsWith('http://localhost:3000/'));
  if(candidates.length!==1)throw new Error('Se exige una única pestaña P12 ya abierta; no se crean ventanas ni pestañas');
  console.log(JSON.stringify(await run(candidates[0],expect)));
}catch(error){console.error(error.message);process.exitCode=1;}
// Termina solo el cliente de prueba, sin enviar una orden de cierre al navegador existente.
process.exit(process.exitCode??0);
