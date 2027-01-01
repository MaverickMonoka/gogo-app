import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createClient } from '@libsql/client';
import { currentBasket, mountCatalogue } from '../catalogue.mjs';
import { draftSql } from '../scripts/prepare-catalogue-drafts.mjs';

const offer = { sku:'g-1', name:"Farmer's test item", unit:'1 kg', category:'Pantry',
  price_cents:2599, image_url:'https://example.test/item.jpg' };

test('shopping list recalculates current prices and excludes stale or invalid rows', () => {
  const now = Date.parse('2026-12-18T20:00:00Z');
  const product = {id:1, price_cents:2599, valid_until:'2026-12-19T20:00:00Z'};
  const saved = {1:2, 2:1, 3:100, 4:1};
  assert.deepEqual(currentBasket([product, {...product,id:2,valid_until:'2026-12-17T20:00:00Z'},
    {...product,id:3}, {...product,id:4,valid_until:null}], saved, now),
    {rows:[{product,quantity:2,subtotal:5198}],total:5198});
  assert.equal(currentBasket([{...product,price_cents:3000}], saved, now).total,6000);
});

test('catalogue intake creates only inactive drafts and cannot overwrite a SKU', async t => {
  const db = createClient({url:':memory:'});
  t.after(() => db.close());
  await db.executeMultiple(readFileSync(new URL('../migrations/0002_staging_catalogue.sql',import.meta.url),'utf8'));
  await db.executeMultiple(draftSql([offer]));
  await db.executeMultiple(draftSql([{...offer,price_cents:9999}]));
  const {rows} = await db.execute('SELECT name, price_cents, active, approved_at FROM gogo_catalogue_offers');
  assert.equal(rows.length,1);
  assert.equal(rows[0].name,offer.name);
  assert.equal(rows[0].price_cents,2599);
  assert.equal(rows[0].active,0);
  assert.equal(rows[0].approved_at,null);
  assert.throws(() => draftSql([offer,{...offer,sku:'G-1'}]),/duplicate/);
  assert.throws(() => draftSql([{...offer,image_url:'https://user:pass@example.test/x'}]),/HTTPS/);
  assert.throws(() => draftSql([{...offer,price_cents:25.99}]),/integer/);
});

test('catalogue shopping list supports add, reload and remove without a write request', async () => {
  const state = new Map();
  const storage = {getItem:k => state.get(k), setItem:(k,v) => state.set(k,v)};
  const product = {id:1,name:'Synthetic maize',unit:'1 kg',category:'Pantry',price_cents:2599,
    valid_until:new Date(Date.now()+60_000).toISOString(),image_url:'https://example.test/item.jpg'};
  const make = async () => {
    const node = (tag = '') => ({
      tag, children:[], value:'', listeners:{}, hidden:true, textContent:'',
      addEventListener(k,f){this.listeners[k]=f;}, append(...c){this.children.push(...c);},
      replaceChildren(...c){this.children=c;}, setAttribute(){},
      showModal(){this.open=true;}, close(){this.open=false;}
    });
    const nodes = Object.fromEntries(['search','category','status','items','detail','detail-content',
      'basket','basket-lines','basket-total','check-estimate','estimate'].map(id => ['catalogue-'+id,node()]));
    const fetch = async (...args) => {
      if (args[0] === '/api/estimate') {
        assert.deepEqual(JSON.parse(args[1].body), {items:[{id:1,quantity:1}]});
        return {ok:true,json:async()=>({preview:true,total_cents:2799,items:[{id:1,quantity:1,price_cents:2799}]})};
      }
      assert.deepEqual(args,['/api/catalogue']);
      return {ok:true,json:async()=>({products:[product]})};
    };
    await mountCatalogue({getElementById:id=>nodes[id],createElement:node,addEventListener(){}},fetch,storage);
    return id => nodes['catalogue-'+id];
  };
  let get = await make();
  get('items').children[0].listeners.click();
  assert.equal(get('detail').open,true);
  get('detail-content').children.at(-1).listeners.click();
  assert.match(get('basket-total').textContent,/25[.,]99/);
  await get('check-estimate').listeners.click();
  assert.match(get('estimate').textContent,/Prices changed/);
  assert.match(get('estimate').textContent,/No order or payment created/);
  get = await make();
  assert.match(get('basket-lines').children[0].children[0].textContent,/× 1/);
  get('basket-lines').children[0].children[3].listeners.click();
  assert.match(get('basket-total').textContent,/51[.,]98/);
  get('basket-lines').children[0].children[2].listeners.click();
  get('basket-lines').children[0].children[2].listeners.click();
  assert.match(get('basket-total').textContent,/empty/);
});
