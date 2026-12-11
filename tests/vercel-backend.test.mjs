import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {createClient} from '@libsql/client';
import {createVercelEndpoint} from '../lib/vercel-gogo.mjs';
import healthFunction from '../api/health.mjs';

const schema=readFileSync(new URL('../ops/vercel-turso-schema.sql',import.meta.url),'utf8');
const settings={TURSO_DATABASE_URL:'libsql://synthetic.example',TURSO_AUTH_TOKEN:'synthetic',GOGO_ENABLE_WRITES:'true'};
async function fixture(t, env){
 const client=createClient({url:':memory:'});
 t.after(()=>client.close());
 await client.executeMultiple(schema);
 return path=>createVercelEndpoint(path,{...settings,VERCEL_ENV:env},{makeClient:()=>client});
}
const fetcher=(endpoint,method='GET',body)=>endpoint(new Request('https://gogo.test/',{method,body:body?JSON.stringify(body):undefined}));
test('Vercel Preview reads freshly initialized Turso-compatible database without enabling writes',async t=>{
 const endpoint=await fixture(t,'preview');
 const health=await fetcher(endpoint('/api/health'));
 const state=await health.json();
 assert.equal(health.status,200);
 assert.equal(state.diagnostics.databaseEngine,'turso');
 assert.equal(state.orderingConfigured,false);
 assert.deepEqual(await (await fetcher(endpoint('/api/products'))).json(),{products:[]});
 for(const path of ['/api/create-order','/api/rides','/api/products','/api/payments/mobicom/webhook']){
  const blocked=await fetcher(endpoint(path),'POST',{});
  assert.equal(blocked.status,403);
 }
 const admin=await endpoint('/api/restaurants')(new Request('https://gogo.test/api/restaurants?mode=admin'));
 assert.equal(admin.status,403);
});
test('Vercel production flags separate write readiness from online payment',async t=>{
 const endpoint=await fixture(t,'production');
 const response=await fetcher(endpoint('/api/health'));
 const state=await response.json();
 assert.equal(state.orderingConfigured,true);
 assert.equal(state.paymentConfigured,false);
 const online=await fetcher(endpoint('/api/create-order'),'POST',{customer:'Test',phone:'0821234567',address:'Fixture',items:[{id:1,q:1}]});
 assert.equal(online.status,503);
 const webhook=await fetcher(endpoint('/api/payments/mobicom/webhook'),'POST',{});
 assert.equal(webhook.status,503);
});
test('Vercel function entry never falls back to Cloudflare with missing database settings',async()=>{
 const response=await fetcher(healthFunction.fetch);
 assert.equal(response.status,503);
 const state=await response.json();
 assert.equal(state.diagnostics.databaseEngine,'turso');
 assert.equal(state.diagnostics.databaseReachable,false);
});
