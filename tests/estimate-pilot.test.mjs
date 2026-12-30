import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createClient } from '@libsql/client';
import { tursoBinding } from '../lib/turso-binding.mjs';
import { netlifyHandler } from '../netlify/functions/gogo-api.mjs';

test('collection estimate uses current server prices without creating orders', async t => {
  const db = createClient({ url: ':memory:' });
  t.after(() => db.close());
  for (const file of ['0001_d1_schema.sql', '0002_staging_catalogue.sql'])
    await db.executeMultiple(readFileSync(new URL('../migrations/'+file, import.meta.url), 'utf8'));
  await db.executeMultiple(`
    INSERT INTO gogo_catalogue_offers(id,sku,name,unit,category,price_cents,image_url,approved_at,valid_until,active)
    VALUES (1,'test1','Synthetic item','1 kg','Test',2599,'https://example.test/item.jpg',datetime('now','-1 hour'),datetime('now','+1 hour'),1),
    (2,'test2','Expired','1 kg','Test',100,'https://example.test/item.jpg',datetime('now','-2 hour'),datetime('now','-1 hour'),1),
    (3,'test3','Draft','1 kg','Test',100,'https://example.test/item.jpg',null,null,0);
  `);
  const run = netlifyHandler(tursoBinding(db));
  const request = body => new Request('https://gogo.test/api/estimate', {method:'POST', headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const call = items => run(request({items}));
  const quote = await call([{id:1,quantity:2}]);
  assert.equal(quote.status,200);
  assert.equal((await quote.json()).total_cents,5198);
  await db.execute("UPDATE gogo_catalogue_offers SET price_cents=3000 WHERE id=1");
  assert.equal((await (await call([{id:1,quantity:2}])).json()).total_cents,6000);
  for (const id of [2,3,99]) assert.equal((await call([{id:1,quantity:1},{id,quantity:1}])).status,409);
  for (const items of [[],[{id:1,quantity:0}],[{id:1,quantity:26}],[{id:1,quantity:1,price_cents:1}],[{id:1,quantity:1},{id:1,quantity:1}]])
    assert.equal((await call(items)).status,400);
  assert.equal((await netlifyHandler(undefined)(request({items:[{id:1,quantity:1}]}))).status,503);
  assert.equal((await db.execute('SELECT COUNT(*) AS n FROM gogo_orders')).rows[0].n,0);
  assert.equal((await run(new Request('https://gogo.test/api/create-order',{method:'POST'}))).status,403);
});
