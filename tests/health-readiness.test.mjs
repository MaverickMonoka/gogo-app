import test from 'node:test';
import assert from 'node:assert/strict';
import health from '../api/health.js';
async function probe(env){
 let status,body;
 const res={setHeader(){},status(code){status=code;return this},json(value){body=value;return this}};
 await health({method:'GET',cloudflareEnv:env},res);
 return {status,body};
}
test('missing D1 binding is degraded',async()=>{
 const r=await probe({});
 assert.equal(r.status,503);
 assert.equal(r.body.orderingConfigured,false);
});
test('unreachable D1 is degraded',async()=>{
 const r=await probe({Gogo:{prepare(){throw new Error('offline')}}});
 assert.equal(r.status,503);
 assert.equal(r.body.diagnostics.databaseBindingPresent,true);
 assert.equal(r.body.diagnostics.databaseReachable,false);
});
test('reachable D1 passes connectivity check',async()=>{
 const r=await probe({Gogo:{prepare(){return {first:async()=>({ready:1})}}}});
 assert.equal(r.status,200);
 assert.equal(r.body.diagnostics.databaseReachable,true);
});
