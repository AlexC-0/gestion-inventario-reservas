import {randomUUID} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
await mkdir('.local/evidence/reservations',{recursive:true});
const origin='http://localhost:3000';
const login=await fetch(origin+'/api/login',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({username:'operaciones',password:process.env.DEMO_OPERATIONS_PASSWORD})});
if(!login.ok)throw new Error('No se pudo preparar la sesión de datos ficticios');
const cookie=login.headers.get('set-cookie')!.split(';')[0]!;
const session=await(await fetch(origin+'/api/session',{headers:{cookie}})).json() as {csrfToken:string};
const headers={origin,cookie,'content-type':'application/json','x-csrf-token':session.csrfToken};
const products=[];
try{
 for(const [suffix,quantity] of [['A',10],['B',8]] as const){
  const sku='ALM-RES-'+suffix+'-'+Date.now();
  const response=await fetch(origin+'/api/products',{method:'POST',headers,body:JSON.stringify({sku,name:'Producto reserva web '+suffix,reason:'Preparación ficticia del recorrido de reservas'})});
  if(response.status!==201)throw new Error('No se pudo crear producto de recorrido');
  const product=await response.json() as {id:string;sku:string;name:string};
  const moved=await fetch(origin+'/api/products/'+product.id+'/movements',{method:'POST',headers:{...headers,'idempotency-key':randomUUID()},body:JSON.stringify({type:'IN',quantity,reason:'Entrada ficticia para reservas web'})});
  if(moved.status!==201)throw new Error('No se pudo registrar entrada del recorrido');
  products.push({...product,physical:quantity,reserved:0,available:quantity});
 }
 const data={command:'node --env-file=.env --import tsx scripts/prepare-reservation-web.ts',database:'p12_dev',products,reason:'Reserva web multilínea '+Date.now(),expectedReserved:[3,2]};
 await writeFile('.local/evidence/reservations/web-fixtures.json',JSON.stringify(data,null,2));
 console.log(JSON.stringify(data));
}finally{await fetch(origin+'/api/logout',{method:'POST',headers});}
