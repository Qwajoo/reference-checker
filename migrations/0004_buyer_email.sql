-- Guest purchase restore: remember the buyer email captured at checkout or from
-- the provider order, and mark when a paid guest order has been bound to a
-- signed-in account (restore is granted once per order).
ALTER TABLE orders ADD COLUMN buyer_email TEXT;
ALTER TABLE orders ADD COLUMN restored_at INTEGER;
CREATE INDEX IF NOT EXISTS idx_orders_buyer_email ON orders(buyer_email);
