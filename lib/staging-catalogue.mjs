const headers = { 'Cache-Control': 'no-store' };

export function approvedImageUrl(value) {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

const offerProjection = 'SELECT id, name, unit, category, description, price_cents, image_url, valid_until FROM gogo_catalogue_offers';

export async function catalogueSchemaReady(binding) {
  try {
    if (!binding) return false;
    await binding.prepare(offerProjection + ' WHERE active = 1 AND approved_at IS NOT NULL LIMIT 0').first();
    return true;
  } catch {
    return false;
  }
}

export async function catalogueResponse(binding) {
  try {
    if (!binding) throw new Error('Catalogue database is not configured');
    const query = await binding.prepare(`
      ${offerProjection}
      WHERE active = 1
        AND julianday(approved_at) <= julianday('now')
        AND julianday(valid_until) > julianday('now')
      ORDER BY category, name, id
    `).bind().all();
    if (!query.success || !Array.isArray(query.results)) throw new Error('Catalogue query failed');
    const products = query.results.flatMap(item => {
      const image = approvedImageUrl(item.image_url);
      return image ? [{ ...item, image_url: image }] : [];
    });
    return Response.json({ products }, { headers });
  } catch {
    return Response.json({ error: 'The catalogue isn’t available yet.' }, { status: 503, headers });
  }
}

// Read-only collection estimate; the server chooses all prices and never creates an order.
export async function estimateResponse(binding, request) {
  const reply = (body, status = 200) => Response.json(body, { status, headers });
  let basket;
  try {
    const raw = await request.text();
    if (raw.length > 8192) return reply({ error: 'Estimate request too large.' }, 413);
    const parsed = JSON.parse(raw);
    basket = parsed?.items;
    if (!Array.isArray(basket) || basket.length < 1 || basket.length > 25 ||
        Object.keys(parsed).some(key => key !== 'items')) throw new Error();
    const ids = new Set();
    for (const row of basket) {
      if (!row || Object.keys(row).some(key => !['id', 'quantity'].includes(key)) ||
          !Number.isSafeInteger(row.id) || row.id < 1 || ids.has(row.id) ||
          !Number.isInteger(row.quantity) || row.quantity < 1 || row.quantity > 25) throw new Error();
      ids.add(row.id);
    }
  } catch {
    return reply({ error: 'Choose 1–25 distinct catalogue products, with quantities from 1 to 25.' }, 400);
  }
  try {
    if (!binding) throw new Error();
    const { success, results } = await binding.prepare(`
      ${offerProjection}
      WHERE active = 1
        AND julianday(approved_at) <= julianday('now')
        AND julianday(valid_until) > julianday('now')
        AND id IN (${basket.map(() => '?').join(',')})
    `).bind(...basket.map(row => row.id)).all();
    if (!success || !Array.isArray(results)) throw new Error();
    const offers = new Map(results.filter(row => approvedImageUrl(row.image_url)).map(row => [row.id, row]));
    let total_cents = 0;
    const items = [];
    for (const {id, quantity} of basket) {
      const offer = offers.get(id);
      if (!offer) return reply({ error: 'An item is no longer approved. Refresh the catalogue and review your list.' }, 409);
      const subtotal_cents = offer.price_cents * quantity;
      if (!Number.isSafeInteger(offer.price_cents) || offer.price_cents < 0 ||
          !Number.isSafeInteger(total_cents + subtotal_cents)) throw new Error();
      total_cents += subtotal_cents;
      items.push({ id, name: offer.name, unit: offer.unit, quantity,
        price_cents: offer.price_cents, subtotal_cents, valid_until: offer.valid_until });
    }
    return reply({ preview: true, items, total_cents, delivery_cents: 0, fulfilment: 'Collection',
      notice: 'Estimate only. Stock must be confirmed. No order, reservation or payment was created.' });
  } catch {
    return reply({ error: 'The catalogue isn’t available yet.' }, 503);
  }
}
