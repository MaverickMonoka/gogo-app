-- Empty schema for a new GoGo Turso database; no sample products or customer data.
CREATE TABLE IF NOT EXISTS gogo_orders(id TEXT PRIMARY KEY,customer_name TEXT NOT NULL,phone TEXT NOT NULL,email TEXT,address TEXT NOT NULL,fulfilment TEXT NOT NULL,items TEXT NOT NULL,subtotal_cents INTEGER NOT NULL,delivery_cents INTEGER NOT NULL,total_cents INTEGER NOT NULL,status TEXT NOT NULL DEFAULT 'payment_pending',payment_method TEXT NOT NULL DEFAULT 'mobicom_pay',payment_status TEXT NOT NULL DEFAULT 'pending',payment_id TEXT,driver_name TEXT,driver_phone TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS orders_created_idx ON gogo_orders(created_at);
CREATE TABLE IF NOT EXISTS gogo_rides(id TEXT PRIMARY KEY,booking_type TEXT NOT NULL,rider_name TEXT NOT NULL,rider_phone TEXT NOT NULL,pickup TEXT NOT NULL,destination TEXT NOT NULL,pickup_at TEXT NOT NULL,passengers INTEGER NOT NULL,vehicle_type TEXT NOT NULL,lodge_name TEXT,notes TEXT,status TEXT NOT NULL DEFAULT 'requested',driver_name TEXT,driver_phone TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS gogo_lodge_partners(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT NOT NULL,contact_name TEXT NOT NULL,contact_phone TEXT NOT NULL,area TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS gogo_restaurants(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT NOT NULL,area TEXT NOT NULL,address TEXT NOT NULL,contact_name TEXT NOT NULL,contact_phone TEXT NOT NULL,cuisine TEXT,description TEXT,status TEXT NOT NULL DEFAULT 'pending',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS gogo_menu_items(id INTEGER PRIMARY KEY AUTOINCREMENT,restaurant_id INTEGER NOT NULL REFERENCES gogo_restaurants(id),name TEXT NOT NULL,description TEXT,price_cents INTEGER NOT NULL,available INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS gogo_restaurant_orders(id TEXT PRIMARY KEY,restaurant_id INTEGER NOT NULL REFERENCES gogo_restaurants(id),customer_name TEXT NOT NULL,customer_phone TEXT NOT NULL,delivery_address TEXT NOT NULL,items TEXT NOT NULL,subtotal_cents INTEGER NOT NULL,delivery_cents INTEGER NOT NULL,total_cents INTEGER NOT NULL,status TEXT NOT NULL DEFAULT 'requested',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS restaurant_menu_idx ON gogo_menu_items(restaurant_id);

CREATE TABLE IF NOT EXISTS gogo_products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sku TEXT UNIQUE,
  name TEXT NOT NULL,
  description TEXT,
  category TEXT NOT NULL,
  unit TEXT NOT NULL,
  price_cents INTEGER NOT NULL CHECK(price_cents >= 0),
  image_url TEXT,
  emoji TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS gogo_products_active_category_idx ON gogo_products(active, category, name);
