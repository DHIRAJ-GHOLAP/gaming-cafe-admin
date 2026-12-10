-- ============================================================================
-- 007: Refund tracking on completed sessions
-- ============================================================================
ALTER TABLE sessions
  ADD COLUMN IF NOT EXISTS refund_amount NUMERIC(10,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS refund_reason TEXT,
  ADD COLUMN IF NOT EXISTS refunded_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS refunded_by UUID REFERENCES profiles(id) ON DELETE SET NULL;
