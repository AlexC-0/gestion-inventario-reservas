export class ApiError extends Error {
  constructor(public status:number,public code:string,message:string,public requestId:string) {super(message);}
}
let csrfToken='';
let visitorId='';
export function setVisitor(id:string) {visitorId=id;}
export function setCsrf(value:string) {csrfToken=value;}
export async function api<T>(path:string,method='GET',body?:unknown,key?:string):Promise<T> {
  const expected=visitorId;
  const response=await fetch('/api'+path,{
    method,credentials:'same-origin',headers:{
      ...(expected?{'X-Visitor-Id':expected}:{}),
      ...(body===undefined?{}:{'Content-Type':'application/json'}),
      ...(method==='GET'?{}:{'X-CSRF-Token':csrfToken}),
      ...(key?{'Idempotency-Key':key}:{}),
    },...(body===undefined?{}:{body:JSON.stringify(body)}),
  });
  const result=await response.json();
  if(response.status===401&&path!=='/login'&&expected===visitorId)window.dispatchEvent(new Event('p12.session-revoked'));
  if(!response.ok) throw new ApiError(response.status,result.error?.code??'HTTP_ERROR',result.error?.message??'No se pudo completar la solicitud.',result.error?.requestId??'');
  return result as T;
}
