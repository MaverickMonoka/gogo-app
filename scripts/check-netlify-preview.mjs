import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';

export async function checkPreview(origin, request = fetch) {
  const base = new URL(origin);
  assert.equal(base.protocol, 'https:', 'Use an HTTPS staging URL');
  assert.equal(base.pathname, '/', 'Supply the project origin, not a page or API path');
  assert.ok(!base.username && !base.password && !base.search && !base.hash, 'Supply an origin without credentials');
  // This check performs no order/ride/payment writes. Redirects fail closed.
  async function json(path, expected, options = {}) {
    const response = await request(new URL(path, base), { ...options, redirect: 'manual', signal: AbortSignal.timeout(15000) });
    assert.equal(response.status, expected, path);
    assert.match(response.headers.get('content-type') || '', /application\/json/i, path);
    assert.match(response.headers.get('cache-control') || '', /no-store/i, path);
    return response.json();
  }
  const health = await json('/api/health', 200);
  assert.equal(health.preview, true, 'Not the staging preview; refusing further checks');
  assert.equal(health.diagnostics?.databaseEngine, 'turso');
  assert.equal(health.diagnostics?.catalogueSchemaReady, true);
  assert.equal(health.orderingConfigured, false);
  assert.equal(health.paymentConfigured, false);
  const catalogue = await json('/api/catalogue', 200);
  const products = await json('/api/products', 200);
  assert.ok(Array.isArray(catalogue.products));
  assert.deepEqual(products, catalogue, 'Catalogue and product aliases disagree');
  await json('/api/estimate', 400, { method: 'POST', headers: {'content-type':'application/json'}, body: '{"items":[]}' });
  if (catalogue.products.length) {
    const offer = catalogue.products[0];
    const estimate = await json('/api/estimate', 200, {
      method: 'POST', headers: {'content-type':'application/json'},
      body: JSON.stringify({items:[{id:offer.id,quantity:1}]})
    });
    assert.equal(estimate.preview, true);
    assert.equal(estimate.total_cents, offer.price_cents);
    assert.equal(estimate.delivery_cents, 0);
    assert.equal(estimate.fulfilment, 'Collection');
  }
  for (const path of ['/api/create-order', '/api/operations', '/api/ride-dispatch', '/api/restaurants?mode=admin']) {
    await json(path, 403);
  }
  return {status:'PASS', catalogueOffers: catalogue.products.length, estimate: catalogue.products.length ? 'priced' : 'empty catalogue; validation only', ordering: 'disabled', payments: 'disabled'};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (process.argv.length !== 3) throw new Error('Usage: node scripts/check-netlify-preview.mjs https://your-staging-project.netlify.app');
    console.log(JSON.stringify(await checkPreview(process.argv[2]), null, 2));
  } catch (error) {
    console.error('Preview check failed:', error.message);
    process.exitCode = 1;
  }
}
