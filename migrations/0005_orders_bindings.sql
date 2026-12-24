-- Orders carry their full checkout binding so the return path and the signed
-- webhook can join the provider order to this exact stored order.
ALTER TABLE orders ADD COLUMN tier_id TEXT;
ALTER TABLE orders ADD COLUMN merchant_reference TEXT;
ALTER TABLE orders ADD COLUMN project TEXT;
ALTER TABLE orders ADD COLUMN store_id TEXT;
ALTER TABLE orders ADD COLUMN period TEXT;
