import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createClient } from '@libsql/client';
import { tursoBinding } from '../lib/turso-binding.mjs';
import handler, { netlifyHandler } from '../netlify/functions/gogo-api.mjs';

const root = 'https://gogo.test';

test('Netlify entry point fails closed without hosted database credentials', async () => {
  const response = await handler(new Request(root + '/api/health'));
  assert.equal(response.status, 503);
  assert.equal((await response.json()).diagnostics.databaseEngine, 'turso');
});

test('Netlify API routes read the migrated libSQL schema and persist a synthetic ride', async t => {
  const client = createClient({ url: ':memory:' });
  t.after(() => client.close());
  const run = netlifyHandler(tursoBinding(client));
  const ready = () => run(new Request(root + '/api/health'));
  assert.equal((await ready()).status, 503);
  await client.executeMultiple(readFileSync(new URL('../migrations/0001_d1_schema.sql', import.meta.url), 'utf8'));
  assert.equal((await ready()).status, 200);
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
