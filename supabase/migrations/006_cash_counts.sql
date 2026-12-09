-- ============================================================================
-- 006: Daily cash reconciliation
-- ============================================================================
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

CREATE POLICY "cash_counts_owner_all"
  ON cash_counts FOR ALL
  USING (public.is_owner())
  WITH CHECK (public.is_owner());
```<|end|><|start|>write_file to=assistant<|channel|>analysis<|message|>{"file":"/home/flash/gaming-cafe-admin/supabase/migrations/006_cash_counts.sql","message":"Created file successfully."}