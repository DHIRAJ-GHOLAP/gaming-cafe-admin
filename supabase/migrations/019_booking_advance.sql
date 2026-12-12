-- ============================================================================
-- 019: Advance payment on bookings, deducted from the session bill.
-- Safe to run more than once.
-- ============================================================================

ALTER TABLE bookings
  ADD COLUMN IF NOT EXISTS advance_amount NUMERIC(10,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS advance_mode TEXT,
  ADD COLUMN IF NOT EXISTS advance_paid_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS session_id UUID REFERENCES sessions(id) ON DELETE SET NULL;

ALTER TABLE sessions
  ADD COLUMN IF NOT EXISTS advance_amount NUMERIC(10,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS advance_mode TEXT,
  ADD COLUMN IF NOT EXISTS booking_id UUID REFERENCES bookings(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_bookings_session ON bookings(session_id);
