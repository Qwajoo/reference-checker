-- orders.currency / orders.provider are bound at checkout and verified on
-- return and on the signed webhook.
ALTER TABLE orders ADD COLUMN currency TEXT;
ALTER TABLE orders ADD COLUMN provider TEXT;
