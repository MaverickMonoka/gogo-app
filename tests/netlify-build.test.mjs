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
  const pages = ['index.html', 'directory.html', 'catalogue.html', 'operations.html', 'driver-rides.html', 'restaurants.html', 'restaurant-admin.html'];
  const files = ['styles.css', 'app.js', 'directory.mjs', 'catalogue.mjs', 'operations.js', 'driver-rides.js', 'restaurants.js', 'restaurant-admin.js'];
  for (const name of [...pages, ...files, 'data']) cpSync(join(root, name), join(temp, name), { recursive: true });
  const build = () => execFileSync(process.execPath, [join(root, 'scripts/build.mjs')], {
    cwd: temp, env: { ...process.env, GOGO_STAGING_PREVIEW: 'true' }
  });
  build();

  for (const page of pages) {
    const html = readFileSync(join(temp, 'public', page), 'utf8');
    assert.match(html, /GoGo preview: prices are examples/);
    if (page === 'index.html') {
      assert.match(html, /id="checkout" disabled>Demo only/);
      assert.match(html, /href="\/directory.html"/);
      assert.match(html, /href="\/catalogue.html"/);
      assert.match(html, /id="demo-grocery-products" hidden/);
    }
    if (page === 'catalogue.html') assert.match(html, /src="\/catalogue.mjs"/);
    if (page === 'directory.html') {
      assert.match(html, /src="\/directory.mjs"/);
      assert.match(html, /aren’t verified GoGo partners/);
    }
  }

  const data = filename => JSON.parse(readFileSync(join(temp, 'public', 'data', filename), 'utf8'));
  const stays = data('emlm-stays.json');
  assert.ok(stays.length >= 51);
  assert.ok(stays.some(stay => stay.area === 'Marble Hall'));
  assert.ok(stays.some(stay => stay.area === 'Jane Furse'));
  assert.ok(stays.every(stay => stay.bookingEnabled === false && stay.verifiedRates === false));
  const kingdom = stays.find(stay => /^Kingdoms Lodge\b/i.test(stay.n));
  assert.ok(kingdom);
  assert.equal(kingdom.whatsapp, '083 235 7449');
  assert.equal(kingdom.bookingEnabled, false);
  assert.equal(kingdom.verifiedRates, false);
  const prospects = data('local-merchant-prospects.json');
  assert.ok(prospects.food.length >= 56);
  assert.ok(prospects.groceries.length >= 51);
  assert.ok([...prospects.food, ...prospects.groceries].some(merchant => merchant.area === 'Mphanama'));
  assert.ok([...prospects.food, ...prospects.groceries].every(merchant =>
    merchant.orderingEnabled === false && merchant.merchantVerified === false
  ));
});
