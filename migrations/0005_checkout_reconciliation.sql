-- Order-scoped buyer opt-in consent for checkout recovery reminders (never inferred).
CREATE TABLE IF NOT EXISTS checkout_reminder_consents (
  order_id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  consented_at INTEGER NOT NULL,
  source TEXT
);

-- One row per order; reminders are suppressed unless explicit consent + real channel exist.
CREATE TABLE IF NOT EXISTS checkout_reminders (
  order_id TEXT PRIMARY KEY,
  status TEXT NOT NULL,
  reason TEXT NOT NULL,
  recorded_at INTEGER NOT NULL
);
