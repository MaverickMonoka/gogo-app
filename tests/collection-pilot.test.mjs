import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createClient } from '@libsql/client';
import { currentBasket } from '../catalogue.mjs';
import { tursoBinding } from '../lib/turso-binding.mjs';
import { netlifyHandler } from '../netlify/functions/gogo-api.mjs';
import worker from '../worker.mjs';

test('offline collection rehearsal: approved items, merchant handover, public checkout closed', async t => {
  const db = createClient({ url: ':memory:' });
  t.after(() => db.close());
  const binding = tursoBinding(db);
  for (const file of ['0001_d1_schema.sql', '0002_staging_catalogue.sql']) {
    await db.executeMultiple(readFileSync(new URL('../migrations/' + file, import.meta.url), 'utf8'));
  }
  const now = Date.now();
  const timestamp = offset => new Date(now + offset * 60_000).toISOString();
  for (const [sku, price, approved, expires] of [
    ['TEST-MAIZE', 2599, timestamp(-5), timestamp(30)],
    ['TEST-EXPIRED', 1999, timestamp(-5), timestamp(-1)],
    ['TEST-DRAFT', 1299, null, null]
  ]) {
    await db.execute({
      sql: 'INSERT INTO gogo_catalogue_offers(sku,name,unit,category,price_cents,image_url,active,approved_at,valid_until) VALUES (?,?,?,?,?,?,?,?,?)',
      args: [sku, sku, '1 kg', 'Test', price, 'https://example.test/test.jpg', approved ? 1 : 0, approved, expires]
    });
  }
  const req = (path, method = 'GET', body, token) => new Request('https://gogo.test' + path, {
    method, body: body === undefined ? undefined : JSON.stringify(body),
    headers: { 'content-type': 'application/json', ...(token && { authorization: 'Bearer ' + token }) }
  });
  const preview = netlifyHandler(binding);
  const response = await preview(req('/api/products'));
  assert.equal(response.status, 200);
  const { products } = await response.json();
  assert.equal(products.length, 1);
  assert.equal(products[0].name, 'TEST-MAIZE');
  const basket = currentBasket(products, { [products[0].id]: 2 });
  assert.equal(basket.total, 5198);
  assert.equal(basket.rows[0].quantity, 2);

  // Inject a fixture to rehearse merchant handling; this is not a checkout or payment.
  const id = 'TEST-COLLECTION-01';
  await db.execute({
    sql: 'INSERT INTO gogo_orders(id,customer_name,phone,address,fulfilment,items,subtotal_cents,delivery_cents,total_cents,status) VALUES (?,?,?,?,?,?,?,?,?,?)',
    args: [id, 'Synthetic customer', '0000000000', 'Test collection desk', 'Collection',
      JSON.stringify(basket.rows.map(({ product, quantity }) => ({ name: product.name, qty: quantity }))),
      basket.total, 0, basket.total, 'paid']
  });
  const merchantCredential = 'local-rehearsal-merchant';
  const driverCredential = 'local-rehearsal-driver';
  const env = { Gogo: binding, GOGO_DATABASE_ENGINE: 'turso', GOGO_MERCHANT_TOKEN: merchantCredential, GOGO_DRIVER_TOKEN: driverCredential };
  const patch = (status, role = 'merchant', token = merchantCredential) => worker.fetch(
    req('/api/operations?role=' + role, 'PATCH', { id, status }, token), env);
  assert.equal((await patch('collected')).status, 409);
  assert.equal((await patch('accepted', 'merchant', 'not-the-merchant')).status, 401);
  for (const next of ['accepted', 'preparing', 'ready']) {
    const result = await patch(next);
    assert.equal(result.status, 200);
    assert.equal((await result.json()).order.status, next);
  }
  assert.equal((await patch('out_for_delivery', 'driver', driverCredential)).status, 409);
  assert.equal((await patch('collected')).status, 200);
  assert.equal((await patch('collected')).status, 409);
  assert.equal((await preview(req('/api/create-order', 'POST', { id }))).status, 403);
  assert.equal((await preview(req('/api/operations?role=merchant', 'GET', undefined, merchantCredential))).status, 403);
  assert.deepEqual((await db.execute('SELECT status,delivery_cents,total_cents FROM gogo_orders')).rows.map(x => ({...x})),
    [{ status: 'collected', delivery_cents: 0, total_cents: 5198 }]);
});
