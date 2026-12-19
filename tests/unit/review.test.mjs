import { afterAll,describe,expect,it } from 'vitest';
import { existsSync,mkdirSync,mkdtempSync,readFileSync,writeFileSync,unlinkSync } from 'node:fs';
import { dirname,join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { reviewFile } from '../../scripts/review.mjs';
mkdirSync('.local/review-tests',{recursive:true});
const root=mkdtempSync('.local/review-tests/run-');
const probe='review-probe-'+randomUUID()+'.txt';
const npmCli=process.env.npm_execpath;
const privateName=['Cham'+'ba','Dia'+'ria'].join(' ');
function runReview(){
 const options={encoding:'utf8',windowsHide:true,timeout:10000};
 if(npmCli && existsSync(npmCli))return spawnSync(process.execPath,[npmCli,'run','review'],options);
 return process.platform==='win32'
   ?spawnSync('cmd.exe',['/d','/c','npm.cmd','run','review'],options)
   :spawnSync('npm',['run','review'],options);
}
afterAll(()=>{try{unlinkSync(probe);}catch(error){if(error.code!=='ENOENT')throw error;}});
function inspect(path,content){
 const file=join(root,randomUUID(),path);mkdirSync(dirname(file),{recursive:true});
 writeFileSync(file,content,{flag:'wx'});return reviewFile(path,readFileSync(file));
}
describe('Revisión de archivos propios nuevos',()=>{
 const labels=[
  ['referencia de tarea','Encar'+'go 06'],['etapa alfanumérica','Fa'+'se 3B'],
  ['marca en minúsculas','p'+'12 / control'],['lista de publicaciones','entre'+'gas 1, 2, 3 y 4'],
  ['marca privada',privateName.toUpperCase()],
 ];
 it.each(labels)('detecta $0 mediante el listado real de archivos nuevos',(_label,content)=>{
  writeFileSync(probe,content,{flag:'wx'});
  try{
   const result=runReview();
   expect(result.status).toBe(1);expect(result.stderr).toContain(probe+': marca editorial');
  }finally{unlinkSync(probe);}
 });
 it('acepta un archivo funcional nuevo mediante el listado real',()=>{
  writeFileSync(probe,'Inventario y reservas. Catálogo de almacén.',{flag:'wx'});
  try{
   const result=runReview();
   expect(result.status,result.stderr).toBe(0);
  }finally{unlinkSync(probe);}
 });
 it.each([['minúsculas',privateName.toLowerCase()],['mayúsculas mezcladas',privateName]])('detecta contenido con $0 mediante npm run review',(_label,content)=>{
  writeFileSync(probe,content,{flag:'wx'});
  try{const result=runReview();expect(result.status).toBe(1);expect(result.stderr).toContain(probe+': marca editorial');}
  finally{unlinkSync(probe);}
 });
 it.each(['scripts','tests','docs/evidencias'])('revisa el contenido de un archivo nuevo en %s',folder=>{
  const path=join(folder,probe);writeFileSync(path,privateName,{flag:'wx'});
  try{const result=runReview();expect(result.status).toBe(1);expect(result.stderr).toContain(path.replaceAll('\\','/')+': marca editorial');}
  finally{unlinkSync(path);}
 });
 it.each([
  ['scripts',privateName.toUpperCase()],
  ['tests',privateName.toLowerCase().replaceAll(' ','-')],
  ['docs/evidencias',privateName.replaceAll(' ','-')],
 ])('revisa nombres nuevos en %s mediante npm run review',(folder,name)=>{
  const path=join(folder,name+'-'+randomUUID()+'.txt');writeFileSync(path,'Inventario y reservas',{flag:'wx'});
  try{const result=runReview();expect(result.status).toBe(1);expect(result.stderr).toContain(path.replaceAll('\\','/')+': nombre fuera del dominio');}
  finally{unlinkSync(path);}
 });
 it.each(['contenido','nombre'])('acepta una ruta de reparto en el %s mediante npm run review',place=>{
  const route='Itine'+'rario de reparto del almacén';
  const path=place==='nombre'?route+'-'+randomUUID()+'.txt':probe;
  writeFileSync(path,place==='contenido'?route:'Inventario y reservas',{flag:'wx'});
  try{const result=runReview();expect(result.status,result.stderr).toBe(0);}
  finally{unlinkSync(path);}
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
