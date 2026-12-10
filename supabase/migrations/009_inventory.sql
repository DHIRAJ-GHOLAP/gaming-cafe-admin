-- ============================================================================
-- 009: Snack inventory tracking
-- ============================================================================
ALTER TABLE menu_items
  ADD COLUMN IF NOT EXISTS stock_qty INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS low_stock_threshold INT NOT NULL DEFAULT 5;
