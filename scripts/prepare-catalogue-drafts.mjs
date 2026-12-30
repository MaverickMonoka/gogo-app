import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { approvedImageUrl } from '../lib/staging-catalogue.mjs';

function field(value, label, max) {
  if (typeof value !== 'string' || !value.trim() || value.length > max || /[\u0000-\u001f\u007f]/u.test(value)) throw new Error('Invalid ' + label);
  return value.trim();
}

export function draftOffers(rows) {
  if (!Array.isArray(rows) || !rows.length || rows.length > 250) throw new Error('Supply 1–250 product rows.');
  const seen = new Set();
  return rows.map((row, i) => {
    try {
      const sku = field(row.sku, 'SKU', 64).toUpperCase();
      if (!/^[A-Z0-9][A-Z0-9._-]*$/.test(sku) || seen.has(sku)) throw new Error('Invalid or duplicate SKU');
      seen.add(sku);
      const image = approvedImageUrl(row.image_url);
      if (!image || image.length > 1024) throw new Error('An HTTPS product photo is required');
      if (!Number.isSafeInteger(row.price_cents) || row.price_cents < 1 || row.price_cents > 10_000_000)
        throw new Error('Price must be a positive integer in cents');
      return {sku, name: field(row.name, 'name', 120), unit: field(row.unit, 'pack size', 60),
        category: field(row.category, 'category', 60), price_cents: row.price_cents, image_url: image,
        description: row.description ? field(row.description, 'description', 400) : '', active: 0};
    } catch (error) {
      throw new Error('Row ' + (i + 1) + ': ' + error.message);
    }
  });
}

export function draftSql(rows) {
  const quote = v => typeof v === 'number' ? String(v) : "'" + v.replaceAll("'", "''") + "'";
  const columns = ['sku','name','unit','category','description','price_cents','image_url','active'];
  return draftOffers(rows).map(row => 'INSERT INTO gogo_catalogue_offers (' + columns.join(', ') +
    ') VALUES (' + columns.map(c => quote(row[c])).join(', ') + ') ON CONFLICT(sku) DO NOTHING;').join('\n') + '\n';
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (!process.argv[2]) throw new Error('Usage: node scripts/prepare-catalogue-drafts.mjs reviewed-products.json');
    const data = JSON.parse(await readFile(process.argv[2], 'utf8'));
    process.stdout.write(draftSql(data));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
