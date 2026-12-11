import { createClient } from '@libsql/client/web';
import { tursoBinding } from './turso-binding.mjs';
import worker from '../worker.mjs';

const publicReads=new Set(['/api/health','/api/products','/api/restaurants']);
const json=(error,status)=>Response.json({error},{status,headers:{'Cache-Control':'no-store'}});
export function createVercelEndpoint(path,settings,{makeClient=createClient}={}){
 const readOnly=settings.VERCEL_ENV!=='production'||settings.GOGO_ENABLE_WRITES!=='true';
 const paymentsDisabled=readOnly||settings.GOGO_ENABLE_ONLINE_PAYMENT!=='true';
 let binding;
 return async request=>{
  const query=new URL(request.url).searchParams;
  if(readOnly&&(request.method!=='GET'||!publicReads.has(path)||(path==='/api/restaurants'&&query.get('mode')==='admin')))return json('GoGo is in read-only preview mode.',403);
  if(paymentsDisabled&&path.startsWith('/api/payments/'))return json('Online payment is not enabled.',503);
  try{
   if(!binding&&settings.TURSO_DATABASE_URL&&settings.TURSO_AUTH_TOKEN){
    const url=new URL(settings.TURSO_DATABASE_URL);
    if(!['libsql:','https:'].includes(url.protocol))return json('GoGo database is not configured.',503);
    binding=tursoBinding(makeClient({url:url.href,authToken:settings.TURSO_AUTH_TOKEN}));
   }
   const url=new URL(request.url);
   if(url.pathname!==path)url.pathname=path;
   const env={
    Gogo:binding,GOGO_READ_ONLY:readOnly,GOGO_DATABASE_ENGINE:'turso',
    GOGO_DISABLE_ONLINE_PAYMENT:paymentsDisabled,
    ASSETS:{fetch:()=>json('Not found',404)}
   };
   return await worker.fetch(url.href===request.url?request:new Request(url,request),env);
  }catch{return json('GoGo service is temporarily unavailable.',503)}
 };
}
export const endpoint=path=>createVercelEndpoint(path,process.env);
