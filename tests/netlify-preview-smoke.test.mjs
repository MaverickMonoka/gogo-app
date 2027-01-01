import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createClient } from '@libsql/client';
import { tursoBinding } from '../lib/turso-binding.mjs';
import { netlifyHandler } from '../netlify/functions/gogo-api.mjs';
import { checkPreview } from '../scripts/check-netlify-preview.mjs';

test('hosted preview smoke checks pass against the migrated Netlify handler', async t => {
  const client = createClient({url: ':memory:'});
  t.after(() => client.close());
  for (const name of ['0001_d1_schema.sql','0002_staging_catalogue.sql']) {
    await client.executeMultiple(readFileSync(new URL('../migrations/' + name, import.meta.url), 'utf8'));
  }
  const handler = netlifyHandler(tursoBinding(client));
  const run = (url, opts) => handler(new Request(url,opts));
  const result = await checkPreview('https://staging.example.test',run);
  assert.equal(result.status,'PASS');
  assert.equal(result.catalogueOffers,0);
  assert.equal(result.ordering,'disabled');
});

test('hosted preview smoke checks stop before any POST on a non-preview origin', async () => {
  const visited = [];
  await assert.rejects(checkPreview('https://staging.example.test', async (url, opts) => {
    visited.push([url.pathname, opts.method || 'GET']);
    return Response.json({preview:false}, {headers:{'cache-control':'no-store'}});
  }), /Not the staging preview/);
  assert.deepEqual(visited,[['/api/health','GET']]);
});
