-- ============================================================================
-- 013: Kitchen role and food order status
-- ============================================================================
-- Kitchen staff see the order queue and mark items ready. Sub-admins and the
-- owner then mark the order delivered to the table.
-- ============================================================================

-- 1. Allow the new 'kitchen' role on profiles.
ALTER TABLE profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
ALTER TABLE profiles
  ADD CONSTRAINT profiles_role_check
  CHECK (role IN ('owner', 'sub_admin', 'kitchen'));

-- 2. Track the kitchen status of every food order.
ALTER TABLE session_food_orders
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS ready_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS ready_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS delivered_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS delivered_by UUID REFERENCES profiles(id) ON DELETE SET NULL;

ALTER TABLE session_food_orders DROP CONSTRAINT IF EXISTS session_food_orders_status_check;
ALTER TABLE session_food_orders
  ADD CONSTRAINT session_food_orders_status_check
  CHECK (status IN ('pending', 'ready', 'delivered'));

CREATE INDEX IF NOT EXISTS idx_session_food_orders_status
  ON session_food_orders(status, created_at);
