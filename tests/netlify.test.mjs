import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createClient } from '@libsql/client';
import { tursoBinding } from '../lib/turso-binding.mjs';
import { createNetlifyHandler, netlifyHandler } from '../netlify/functions/gogo-api.mjs';

const root = 'https://gogo.test';

test('Netlify entry point fails closed without hosted database credentials', async () => {
  const response = await createNetlifyHandler({})(new Request(root + '/api/health'));
  assert.equal(response.status, 503);
  assert.equal((await response.json()).diagnostics.databaseEngine, 'turso');
});

test('Netlify API routes read the migrated libSQL schema and persist a synthetic ride', async t => {
  const client = createClient({ url: ':memory:' });
  t.after(() => client.close());
  const run = netlifyHandler(tursoBinding(client), { testRides: true });
  const ready = () => run(new Request(root + '/api/health'));
  assert.equal((await ready()).status, 503);
  await client.executeMultiple(readFileSync(new URL('../migrations/0001_d1_schema.sql', import.meta.url), 'utf8'));
  assert.equal((await ready()).status, 503, 'Core tables alone must not show a healthy preview');
  await client.executeMultiple(readFileSync(new URL('../migrations/0002_staging_catalogue.sql', import.meta.url), 'utf8'));
  const health = await ready();
  assert.equal(health.status, 200);
  const state = await health.json();
  assert.equal(state.diagnostics.catalogueSchemaReady, true);
  assert.equal(state.orderingConfigured, false);
  assert.equal(state.paymentConfigured, false);
  for (const path of ['/api/catalogue', '/api/products']) {
    assert.deepEqual(await (await run(new Request(root + path))).json(), {products: []});
  }
  const ride = await run(new Request(root + '/api/rides', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      booking_type: 'now', rider_name: 'Synthetic rider', rider_phone: '0000000000',
      pickup: 'Test point A', destination: 'Test point B'
    })
  }));
  assert.equal(ride.status, 201);
  const { id } = await ride.json();
  const { rows } = await client.execute({ sql: 'SELECT rider_name FROM gogo_rides WHERE id = ?', args: [id] });
  assert.equal(rows[0].rider_name, 'Synthetic rider');
  assert.equal((await run(new Request(root + '/api/unknown'))).status, 404);
});

test('Netlify preview denies submissions by default and always denies payments', async () => {
  const blocked = [
    ['/api/rides', 'POST'],
    ['/api/restaurants', 'POST'],
    ['/api/lodges', 'POST'],
    ['/api/operations', 'PATCH'],
    ['/api/create-order', 'POST'],
    ['/api/payments/mobicom/webhook', 'POST']
  ];
  for (const [path, method] of blocked) {
    const response = await netlifyHandler(undefined)(new Request(root + path, { method }));
    assert.equal(response.status, 403, path);
    assert.equal(response.headers.get('cache-control'), 'no-store');
  }
  for (const path of ['/api/create-order', '/api/payments/mobicom/webhook']) {
    const response = await netlifyHandler(undefined, { testRides: true })(
      new Request(root + path, { method: 'POST' })
    );
    assert.equal(response.status, 403, path);
  }
});

test('Netlify preview blocks private dashboard reads before touching data', async () => {
  const binding = { prepare() { assert.fail('Private dashboard must not query the database'); } };
  for (const path of ['/api/operations?role=merchant', '/api/ride-dispatch', '/api/restaurants?mode=admin']) {
    const response = await netlifyHandler(binding)(new Request(root + path, {
      headers: {authorization: 'Bearer synthetic-test-token'}
    }));
    assert.equal(response.status, 403, path);
    assert.equal(response.headers.get('cache-control'), 'no-store');
  }
});
