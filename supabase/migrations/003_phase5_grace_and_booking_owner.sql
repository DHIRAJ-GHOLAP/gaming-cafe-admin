-- Migration 003: phase 5 rules
-- 1. One grace hour: a session may be extended by one hour after its booked
--    time runs out. After that, only an owner may extend further.
-- 2. Slot booking is owner-only; sub-admins only see the live floor.

ALTER TABLE sessions
  ADD COLUMN IF NOT EXISTS grace_hour_used BOOLEAN NOT NULL DEFAULT false;

-- Bookings: owner only (sub-admins use the floor board, not the booking form).
DROP POLICY IF EXISTS "bookings_select_staff" ON bookings;
DROP POLICY IF EXISTS "bookings_insert_staff" ON bookings;
DROP POLICY IF EXISTS "bookings_update_staff" ON bookings;
DROP POLICY IF EXISTS "bookings_delete_owner" ON bookings;

CREATE POLICY "bookings_select_owner" ON bookings
  FOR SELECT USING (public.is_owner());
CREATE POLICY "bookings_insert_owner" ON bookings
  FOR INSERT WITH CHECK (public.is_owner());
CREATE POLICY "bookings_update_owner" ON bookings
  FOR UPDATE USING (public.is_owner()) WITH CHECK (public.is_owner());
CREATE POLICY "bookings_delete_owner" ON bookings
  FOR DELETE USING (public.is_owner());