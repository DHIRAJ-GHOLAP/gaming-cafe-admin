-- ============================================================================
-- 004: Per-game timing timeline for sessions
-- ============================================================================

CREATE TABLE IF NOT EXISTS session_game_events (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  session_id UUID NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  game_id UUID REFERENCES games_catalog(id) ON DELETE SET NULL,
  title_snapshot TEXT,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ended_at TIMESTAMPTZ,
  created_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_session_game_events_session
  ON session_game_events(session_id, started_at);

ALTER TABLE session_game_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "session_game_events_select_staff"
  ON session_game_events FOR SELECT
  USING (public.is_active_staff());

CREATE POLICY "session_game_events_insert_staff"
  ON session_game_events FOR INSERT
  WITH CHECK (public.is_active_staff() AND (created_by IS NULL OR created_by = auth.uid()));

CREATE POLICY "session_game_events_update_staff"
  ON session_game_events FOR UPDATE
  USING (public.is_active_staff())
  WITH CHECK (public.is_active_staff());

-- Allow realtime (optional)
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE session_game_events;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
