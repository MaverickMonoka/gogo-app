import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createClient } from '@libsql/client';
import { tursoBinding } from '../lib/turso-binding.mjs';
import { netlifyHandler } from '../netlify/functions/gogo-api.mjs';
import { filterProducts } from '../catalogue.mjs';

const root = 'https://gogo.test';
const migration = readFileSync(new URL('../migrations/0002_staging_catalogue.sql', import.meta.url), 'utf8');

test('Netlify catalogue is empty until approved items exist and hides expired or unsafe offers', async t => {
  const client = createClient({ url: ':memory:' });
  t.after(() => client.close());
  const binding = tursoBinding(client);
  const run = netlifyHandler(binding, { testRides: true });
  const read = () => run(new Request(root + '/api/catalogue'));
  assert.equal((await read()).status, 503);
  await client.executeMultiple(migration);
  await client.executeMultiple(migration);
  assert.deepEqual(await (await read()).json(), { products: [] });
  const date = n => new Date(Date.now() + n * 60_000).toISOString();
  const add = (sku, active, approvedAt, expiry, photo) =>
    client.execute({
      sql: 'INSERT INTO gogo_catalogue_offers(sku,name,unit,category,price_cents,image_url,active,approved_at,valid_until) VALUES(?,?,?,?,?,?,?,?,?)',
      args: [sku, 'Synthetic ' + sku, '1 kg', 'Pantry', 2599, photo, active, approvedAt, expiry]
    });
  const image = 'https://example.test/sample.jpg';
  await add('current', 1, date(-30), date(60), image);
  await add('expired', 1, date(-30), date(-1), image);
  await add('not-approved', 0, null, null, image);
  await add('future', 1, date(5), date(60), image);
  await add('unsafe-photo', 1, date(-30), date(60), 'https://user:pass@example.test/photo.jpg');
  await assert.rejects(add('invalid-active', 1, null, null, image));
  const response = await read();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const { products } = await response.json();
  assert.deepEqual(products.map(item => item.name), ['Synthetic current']);
  assert.equal(products[0].price_cents, 2599);
  assert.equal(products[0].image_url, image);
  assert.equal((await run(new Request(root + '/api/catalogue', { method: 'POST' }))).status, 403);
});

test('catalogue search matches name and pack size without changing verified data', () => {
  const products = [
    { name: 'Synthetic maize', unit: '5 kg', description: '', category: 'Pantry' },
    { name: 'Synthetic milk', unit: '1 l', description: '', category: 'Dairy' }
  ];
  assert.deepEqual(filterProducts(products, '  MAIZE 5 ', 'Pantry'), [products[0]]);
  assert.deepEqual(filterProducts(products, 'milk', 'Pantry'), []);
});
