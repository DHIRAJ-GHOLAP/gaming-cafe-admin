-- ============================================================================
-- Apply missing production changes: 005, 006, 007, 009 and 019.
-- Run this once in the Supabase SQL Editor.
-- It is safe to run more than once.
-- ============================================================================

-- 005: Station maintenance mode
ALTER TABLE stations
  ADD COLUMN IF NOT EXISTS is_maintenance BOOLEAN NOT NULL DEFAULT false;

UPDATE stations SET is_maintenance = false WHERE is_maintenance IS NULL;

-- 006: Daily cash reconciliation
CREATE TABLE IF NOT EXISTS cash_counts (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  count_date DATE NOT NULL UNIQUE,
  expected_cash NUMERIC(10,2) NOT NULL DEFAULT 0,
  counted_cash NUMERIC(10,2) NOT NULL DEFAULT 0,
  note TEXT,
  counted_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE cash_counts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "cash_counts_owner_all" ON cash_counts;

CREATE POLICY "cash_counts_owner_all"
  ON cash_counts FOR ALL
  USING (public.is_owner())
  WITH CHECK (public.is_owner());

-- 007: Refund tracking on completed sessions
ALTER TABLE sessions
  ADD COLUMN IF NOT EXISTS refund_amount NUMERIC(10,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS refund_reason TEXT,
  ADD COLUMN IF NOT EXISTS refunded_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS refunded_by UUID REFERENCES profiles(id) ON DELETE SET NULL;

-- 009: Snack inventory tracking
ALTER TABLE menu_items
  ADD COLUMN IF NOT EXISTS stock_qty INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS low_stock_threshold INT NOT NULL DEFAULT 5;

-- 019: Advance payment on bookings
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
