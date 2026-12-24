-- shipsite_events final shape per owner-accounts.md "Events":
-- id "evt_" + 16 hex, name, path, props, occurred_at, sid.
-- 0001 as originally applied created an INTEGER-id/created_at shape; this
-- rebuilds it to the spec, carrying any existing rows over (additive:
-- table and indexes only, no deletion trigger, no cleanup).
CREATE TABLE shipsite_events_new (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  path TEXT,
  props TEXT,
  occurred_at INTEGER NOT NULL,
  sid TEXT
);
INSERT INTO shipsite_events_new (id, name, path, props, occurred_at, sid)
  SELECT 'evt_' || printf('%016x', id), name, path, props, created_at, sid
  FROM shipsite_events;
DROP TABLE shipsite_events;
ALTER TABLE shipsite_events_new RENAME TO shipsite_events;
CREATE INDEX IF NOT EXISTS idx_events_name ON shipsite_events(name);
CREATE INDEX IF NOT EXISTS idx_events_occurred ON shipsite_events(occurred_at);
CREATE INDEX IF NOT EXISTS idx_events_sid ON shipsite_events(sid);
