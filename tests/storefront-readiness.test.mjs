import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';

const js=readFileSync(new URL('../app.js',import.meta.url),'utf8');
const storefront=js.slice(0,js.indexOf('function orders()'));
function setup(handler,initialCart='[]'){
 const elements=new Map(), calls=[];
 const get=id=>{
  if(!elements.has(id))elements.set(id,{value:'',innerHTML:'',textContent:'',classList:{toggle(){},add(){},remove(){}},replaceChildren(){},append(){},addEventListener(){}});
  return elements.get(id);
 };
 const context=vm.createContext({window:{},document:{querySelector:get,createElement:()=>get('button')},localStorage:{getItem:()=>initialCart,setItem(){}},fetch:async url=>{calls.push(url);return handler(url)},alert(){}});
 vm.runInContext(storefront,context);
 return {context,get,calls,eval(code){return vm.runInContext(code,context)}};
}
const response=(ok,value)=>({ok,json:async()=>value});
test('search keeps the outage message and a saved basket cannot submit',async()=>{
 const x=setup(()=>response(false,{error:'unavailable'}),'[{"id":1,"n":"Old product","p":12,"q":1}]');
 await x.eval('loadProducts()');
 x.get('#search').value='milk';
 x.eval('render();checkout()');
 await x.eval('window.placeOrder()');
 assert.match(x.get('#products').innerHTML,/temporarily unavailable/);
 assert.match(x.get('#modalBody').innerHTML,/basket is still saved/);
 assert.deepEqual(x.calls,['/api/health','/api/products']);
});
test('empty catalogue is distinct from an outage',async()=>{
 const x=setup(url=>url.endsWith('health')?response(true,{orderingConfigured:true}):response(true,{products:[]}));
 await x.eval('loadProducts()');
 assert.match(x.get('#products').innerHTML,/No grocery products are available/);
});
test('cash is offered without advertising unconfigured online payments',async()=>{
 const x=setup(url=>url.endsWith('health')?response(true,{orderingConfigured:true,paymentConfigured:false}):response(true,{products:[{id:1,name:'Test',unit:'bag',category:'Pantry',price_cents:100}]}));
 await x.eval('loadProducts()');
 x.eval('window.add(1);checkout()');
 assert.match(x.get('#modalBody').innerHTML,/Cash on handover/);
 assert.doesNotMatch(x.get('#modalBody').innerHTML,/Mobicom Pay/);
});
