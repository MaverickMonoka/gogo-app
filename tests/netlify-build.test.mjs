import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root = fileURLToPath(new URL('../', import.meta.url));

test('Netlify build publishes labelled preview pages and directory data', t => {
  const temp = mkdtempSync(join(tmpdir(), 'gogo-netlify-build-'));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const pages = ['index.html', 'operations.html', 'driver-rides.html', 'restaurants.html', 'restaurant-admin.html'];
  const files = ['styles.css', 'app.js', 'operations.js', 'driver-rides.js', 'restaurants.js', 'restaurant-admin.js'];
  for (const name of [...pages, ...files, 'data']) cpSync(join(root, name), join(temp, name), { recursive: true });
  const build = () => execFileSync(process.execPath, [join(root, 'scripts/build.mjs')], {
    cwd: temp, env: { ...process.env, GOGO_STAGING_PREVIEW: 'true' }
  });
  build();

  for (const page of pages) {
    const html = readFileSync(join(temp, 'public', page), 'utf8');
    assert.match(html, /GoGo preview: prices are examples/);
    if (page === 'index.html') assert.match(html, /id="checkout" disabled>Demo only/);
  }

  const data = filename => JSON.parse(readFileSync(join(temp, 'public', 'data', filename), 'utf8'));
  const stays = data('emlm-stays.json');
  const kingdom = stays.find(stay => /^Kingdoms Lodge\b/i.test(stay.n));
  assert.ok(kingdom);
  assert.equal(kingdom.bookingEnabled, false);
  assert.equal(kingdom.verifiedRates, false);
  const prospects = data('local-merchant-prospects.json');
  assert.ok(prospects.food.length >= 15);
  assert.ok(prospects.groceries.length >= 10);
});
