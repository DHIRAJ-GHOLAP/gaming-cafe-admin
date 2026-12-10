-- ============================================================================
-- 017: Happy hour configuration
-- ============================================================================

ALTER TABLE cafe_settings
  ADD COLUMN IF NOT EXISTS happy_hour_enabled BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS happy_hour_start TEXT,
  ADD COLUMN IF NOT EXISTS happy_hour_end TEXT,
  ADD COLUMN IF NOT EXISTS happy_hour_discount_percent NUMERIC(5,2) NOT NULL DEFAULT 50.00;

-- Default window: 14:00 - 17:00, off by default.
UPDATE cafe_settings
SET
  happy_hour_start = COALESCE(happy_hour_start, '14:00'),
  happy_hour_end = COALESCE(happy_hour_end, '17:00')
WHERE id = 1;