-- shipsite_events indexes. The table itself is created in 0001 in the final
-- shape per owner-accounts.md "Events" (id "evt_" + 16 hex, name, path,
-- props, occurred_at, sid). The original INTEGER-id/created_at shape that an
-- earlier version of this migration rebuilt has been carried over and applied
-- on the preview and production databases already; for fresh databases 0001
-- alone gives the spec shape. Additive: indexes only, no deletion trigger,
-- no cleanup.
CREATE INDEX IF NOT EXISTS idx_events_name ON shipsite_events(name);
CREATE INDEX IF NOT EXISTS idx_events_occurred ON shipsite_events(occurred_at);
CREATE INDEX IF NOT EXISTS idx_events_sid ON shipsite_events(sid);
