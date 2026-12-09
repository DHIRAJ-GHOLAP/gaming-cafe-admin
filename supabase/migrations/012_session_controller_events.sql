-- ============================================================================
-- 012: Per-player timing for multiplayer sessions
-- ============================================================================
-- Each row is one extra player (controller) on a session. The player is billed
-- from started_at until ended_at, so adding or removing a player mid-session
-- changes the bill only for the time that player was active.
-- ============================================================================

CREATE TABLE IF NOT EXISTS session_controller_events (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  session_id UUID NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ended_at TIMESTAMPTZ,
  created_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_session_controller_events_session
  ON session_controller_events(session_id, started_at);

ALTER TABLE session_controller_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "session_controller_events_select_staff"
  ON session_controller_events FOR SELECT
  USING (public.is_active_staff());

CREATE POLICY "session_controller_events_insert_staff"
  ON session_controller_events FOR INSERT
  WITH CHECK (public.is_active_staff() AND (created_by IS NULL OR created_by = auth.uid()));

CREATE POLICY "session_controller_events_update_staff"
  ON session_controller_events FOR UPDATE
  USING (public.is_active_staff())
  WITH CHECK (public.is_active_staff());

CREATE POLICY "session_controller_events_delete_staff"
  ON session_controller_events FOR DELETE
  USING (public.is_active_staff());

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE session_controller_events;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
