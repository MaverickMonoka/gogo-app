-- Netlify/Turso staging only. Apply after the base schema.
-- There are deliberately no products or demo prices in this migration.
CREATE TABLE IF NOT EXISTS gogo_catalogue_offers (
  id INTEGER PRIMARY KEY,
  sku TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  unit TEXT NOT NULL CHECK (length(trim(unit)) > 0),
  category TEXT NOT NULL CHECK (length(trim(category)) > 0),
  description TEXT NOT NULL DEFAULT '',
  price_cents INTEGER NOT NULL CHECK (typeof(price_cents) = 'integer' AND price_cents >= 0),
  image_url TEXT NOT NULL CHECK (image_url LIKE 'https://%'),
  approved_at TEXT,
  valid_until TEXT,
  active INTEGER NOT NULL DEFAULT 0 CHECK (active IN (0, 1)),
  CHECK (active = 0 OR (
    julianday(approved_at) IS NOT NULL AND julianday(valid_until) IS NOT NULL
    AND julianday(valid_until) > julianday(approved_at)
  ))
);
CREATE INDEX IF NOT EXISTS gogo_catalogue_offers_public_idx ON gogo_catalogue_offers(active, category, name);
