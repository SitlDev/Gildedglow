CREATE TABLE IF NOT EXISTS kv ( k TEXT PRIMARY KEY, v TEXT, exp INTEGER );
CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  stripe_session TEXT UNIQUE,
  status TEXT NOT NULL,            -- paid -> sent_to_cj -> shipped
  packs INTEGER NOT NULL,
  units INTEGER NOT NULL,
  amount_cents INTEGER,
  buyer_name TEXT, buyer_email TEXT, buyer_phone TEXT,
  ship_json TEXT,
  cj_order_id TEXT, logistic TEXT,
  tracking TEXT, tracking_url TEXT, shipped_at TEXT,
  followup_sent INTEGER NOT NULL DEFAULT 0,
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
