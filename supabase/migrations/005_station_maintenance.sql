-- ============================================================================
-- 005: Station maintenance mode
-- ============================================================================
ALTER TABLE stations
  ADD COLUMN IF NOT EXISTS is_maintenance BOOLEAN NOT NULL DEFAULT false;

UPDATE stations SET is_maintenance = false WHERE is_maintenance IS NULL;
