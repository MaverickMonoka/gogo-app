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
