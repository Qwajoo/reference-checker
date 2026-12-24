-- Reference Checker schema: sessions, orders, credits, usage, contact, events.
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  google_sub TEXT,
  email TEXT,
  created_at INTEGER,
  expires_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_sessions_google ON sessions(google_sub);
CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  google_sub TEXT,
  plan TEXT,
  amount_usd REAL,
  status TEXT,
  provider_order_id TEXT,
  created_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_orders_google ON orders(google_sub);
CREATE TABLE IF NOT EXISTS credit_balance (
  google_sub TEXT PRIMARY KEY,
  credits INTEGER,
  updated_at INTEGER
);
CREATE TABLE IF NOT EXISTS usage_counters (
  google_sub TEXT,
  period TEXT,
  used INTEGER,
  PRIMARY KEY (google_sub, period)
);
CREATE TABLE IF NOT EXISTS shipsite_contact_messages (
  id TEXT PRIMARY KEY,
  name TEXT,
  email TEXT,
  message TEXT,
  created_at INTEGER
);
CREATE TABLE IF NOT EXISTS shipsite_events (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  path TEXT,
  props TEXT,
  occurred_at INTEGER NOT NULL,
  sid TEXT
);
CREATE INDEX IF NOT EXISTS idx_events_name ON shipsite_events(name);
CREATE INDEX IF NOT EXISTS idx_events_occurred ON shipsite_events(occurred_at);
