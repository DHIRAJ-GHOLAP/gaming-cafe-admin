-- ============================================================================
-- 008: GST invoice fields + customer feedback
-- ============================================================================
ALTER TABLE cafe_settings
  ADD COLUMN IF NOT EXISTS gst_number TEXT,
  ADD COLUMN IF NOT EXISTS gst_rate NUMERIC(5,2) NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS feedback (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  session_id UUID REFERENCES sessions(id) ON DELETE CASCADE,
  customer_phone TEXT,
  rating INT CHECK (rating BETWEEN 1 AND 5),
  comment TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE feedback ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "feedback_insert_staff" ON feedback;
DROP POLICY IF EXISTS "feedback_select_owner" ON feedback;

CREATE POLICY "feedback_insert_staff"
  ON feedback FOR INSERT
  WITH CHECK (public.is_active_staff());

CREATE POLICY "feedback_select_owner"
  ON feedback FOR SELECT
  USING (public.is_owner());
