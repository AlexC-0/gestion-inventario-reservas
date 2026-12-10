import { afterAll,describe,expect,it } from 'vitest';
import { mkdirSync,mkdtempSync,readFileSync,writeFileSync,unlinkSync } from 'node:fs';
import { dirname,join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { reviewFile } from '../../scripts/review.mjs';
mkdirSync('.local/review-tests',{recursive:true});
const root=mkdtempSync('.local/review-tests/run-');
const probe='review-probe-'+randomUUID()+'.txt';
afterAll(()=>{try{unlinkSync(probe);}catch(error){if(error.code!=='ENOENT')throw error;}});
function inspect(path,content){
 const file=join(root,randomUUID(),path);mkdirSync(dirname(file),{recursive:true});
 writeFileSync(file,content,{flag:'wx'});return reviewFile(path,readFileSync(file));
}
describe('Revisión de archivos propios nuevos',()=>{
 const labels=[
  ['referencia de tarea','Encar'+'go 06'],['etapa alfanumérica','Fa'+'se 3B'],
  ['marca en minúsculas','p'+'12 / control'],['lista de publicaciones','entre'+'gas 1, 2, 3 y 4'],
  ['ruta de aprendizaje','itine'+'rario de formación'],
 ];
 it.each(labels)('detecta $0 mediante el listado real de archivos nuevos',(_label,content)=>{
  writeFileSync(probe,content,{flag:'wx'});
  try{
   const result=spawnSync(process.execPath,['scripts/review.mjs'],{encoding:'utf8'});
   expect(result.status).toBe(1);expect(result.stderr).toContain(probe+': marca editorial');
  }finally{unlinkSync(probe);}
 });
 it('acepta un archivo funcional nuevo mediante el listado real',()=>{
  writeFileSync(probe,'Inventario y reservas. Catálogo de almacén.',{flag:'wx'});
  try{
   const result=spawnSync(process.execPath,['scripts/review.mjs'],{encoding:'utf8'});
   expect(result.status,result.stderr).toBe(0);
  }finally{unlinkSync(probe);}
 });
 it('revisa también nombres de archivo y evidencias nuevas',()=>{
  expect(inspect('docs/evidencias/nota.md',labels[0][1])).not.toEqual([]);
  expect(inspect(labels[0][1]+'.md','Inventario y reservas')).not.toEqual([]);
 });
 it('acepta nombres funcionales, créditos y referencias técnicas',()=>{
  expect(inspect('docs/inventario.md','Inventario y reservas. Caja de repuestos. PostgreSQL y React; licencia MIT.')).toEqual([]);
  expect(inspect('scripts/configuracion.ts',"const cookie='p12_session'; const pending='p12.pending.'; const database='p12_test';")).toEqual([]);
 });
 it('limita los marcadores persistidos y anclajes a sus consumidores documentados',()=>{
  const marker="project:'P"+'12\'';
  const anchor='Definición P'+'12 Inventario';
  expect(inspect('scripts/server-control.mjs',marker)).toEqual([]);
  expect(inspect('scripts/browser-native.ps1',anchor)).toEqual([]);
  expect(inspect('docs/nueva.md',marker)).not.toEqual([]);
  expect(inspect('docs/nueva.md',anchor)).not.toEqual([]);
 });
 it('acepta únicamente los bytes exactos de los cuatro recibos originales',()=>{
  for(const path of ['docs/evidencias/entrega-1.json','docs/evidencias/entrega-2.json','docs/evidencias/entrega-3.json','docs/evidencias/entrega-4.json']){
   const bytes=readFileSync(path);expect(inspect(path,bytes)).toEqual([]);
   expect(inspect(path,Buffer.concat([bytes,Buffer.from('\n')]))).not.toEqual([]);
  }
 });
});
