-- Migration 002: security hardening
-- Applies the guards the app cannot enforce from the browser:
--   1. one live session per station (no double billing)
--   2. sub-admins cannot forge a closed bill straight into the table
--   3. bookings on one station cannot overlap in time
-- Safe to re-run.

-- 1. Only one active/paused session per station ---------------------------------
CREATE UNIQUE INDEX IF NOT EXISTS uniq_live_session_per_station
  ON sessions (station_id)
  WHERE status IN ('active', 'paused');

-- 2. Sub-admin insert guard ------------------------------------------------------
-- A sub-admin may only open a live session. Closed bills, payments and discounts
-- must go through an update, where enforce_session_rbac() already checks the cap.
CREATE OR REPLACE FUNCTION public.guard_staff_session_insert()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR public.is_owner() THEN
    RETURN NEW;
  END IF;

  IF NEW.status NOT IN ('active', 'paused') THEN
    RAISE EXCEPTION 'Staff can only open a live session';
  END IF;

  NEW.final_total := 0;
  NEW.amount_paid := 0;
  NEW.payment_splits := '[]'::jsonb;
  NEW.discount_value := 0;
  NEW.discount_reason := NULL;
  NEW.closed_by := NULL;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_staff_session_insert ON sessions;
CREATE TRIGGER trg_guard_staff_session_insert
  BEFORE INSERT ON sessions
  FOR EACH ROW EXECUTE FUNCTION public.guard_staff_session_insert();

-- 3. Booking overlap protection --------------------------------------------------
CREATE EXTENSION IF NOT EXISTS btree_gist;

DO $$
BEGIN
  ALTER TABLE bookings
    ADD CONSTRAINT bookings_no_overlap
    EXCLUDE USING gist (
      station_id WITH =,
      tstzrange(start_time, end_time) WITH &&
    ) WHERE (status IN ('confirmed', 'checked_in'));
EXCEPTION
  WHEN duplicate_object THEN NULL;
  WHEN duplicate_table THEN NULL;
END $$;
