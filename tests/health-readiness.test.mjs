import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import worker from '../worker.mjs';

const schema = readFileSync(new URL('../migrations/0001_d1_schema.sql', import.meta.url), 'utf8');

function sqliteBinding(t, { migrated = false } = {}) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  if (migrated) db.exec(schema);
  return {
    db,
    binding: {
      prepare(sql) {
        const statement = db.prepare(sql);
        return { async first() { return statement.get() ?? null; } };
      }
    }
  };
}

async function health(env = {}) {
  const response = await worker.fetch(new Request('https://gogo.test/api/health'), env);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  return { response, body: await response.json() };
}

function assertReadiness(result, expected) {
  const { response, body } = result;
  const ready = expected.databaseReachable && expected.schemaReady;
  assert.equal(response.status, ready ? 200 : 503);
  assert.equal(body.status, ready ? 'ok' : 'degraded');
  assert.equal(body.orderingConfigured, ready);
  for (const [key, value] of Object.entries(expected)) {
    assert.equal(body.diagnostics[key], value, key);
  }
}

test('Worker health rejects the stale DB binding name', async () => {
  const staleBinding = { prepare() { assert.fail('The stale binding must not be queried'); } };
  assertReadiness(await health({ DB: staleBinding }), {
    databaseBindingPresent: false, databaseReachable: false, schemaReady: false
  });
});

test('Worker health reports a failed D1 query without exposing its error', async () => {
  const binding = { prepare() { return { async first() { throw new Error('private DB error'); } }; } };
  const result = await health({ Gogo: binding });
  assertReadiness(result, {
    databaseBindingPresent: true, databaseReachable: false, schemaReady: false
  });
  assert.doesNotMatch(JSON.stringify(result.body), /private DB error/);
});

test('Worker health reports reachable but unready before the migration', async t => {
  const { binding } = sqliteBinding(t);
  assertReadiness(await health({ Gogo: binding }), {
    databaseBindingPresent: true, databaseReachable: true, schemaReady: false
  });
});

test('Worker health accepts the base migration and rejects a missing application table', async t => {
  const { db, binding } = sqliteBinding(t, { migrated: true });
  assertReadiness(await health({ Gogo: binding }), {
    databaseBindingPresent: true, databaseReachable: true, schemaReady: true
  });
  db.exec('DROP TABLE gogo_rides; CREATE TABLE unrelated_table (id INTEGER)');
  assertReadiness(await health({ Gogo: binding }), {
    databaseBindingPresent: true, databaseReachable: true, schemaReady: false
  });
});
