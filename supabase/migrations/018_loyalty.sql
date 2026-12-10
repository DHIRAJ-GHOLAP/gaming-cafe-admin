-- ============================================================================
-- 018: Customer loyalty (points, free minutes, tier)
-- ============================================================================

ALTER TABLE customers
  ADD COLUMN IF NOT EXISTS loyalty_points INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS free_minutes INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS loyalty_tier TEXT NOT NULL DEFAULT 'bronze';

-- Helpful index for loyalty lookups
CREATE INDEX IF NOT EXISTS idx_customers_loyalty_tier ON customers(loyalty_tier);