-- 015: permanent receipt-history link per customer
-- Each customer gets a unique, unguessable token. Staff send a link built from
-- it (/r/<token>) so the customer can open all their past receipts and rate them.

ALTER TABLE customers
  ADD COLUMN IF NOT EXISTS public_token UUID NOT NULL DEFAULT gen_random_uuid();

CREATE UNIQUE INDEX IF NOT EXISTS customers_public_token_idx
  ON customers(public_token);

-- Backfill any row that somehow missed the default (older Postgres).
UPDATE customers SET public_token = gen_random_uuid() WHERE public_token IS NULL;