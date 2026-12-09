-- ============================================================================
-- 014: Five staff roles
-- ============================================================================
-- owner     : everything
-- admin     : everything except finance, pricing, WhatsApp API and announcements
-- sub_admin : same as admin, but cannot reset another staff password
-- manager   : floor, floor map, kitchen, customers
-- staff     : floor, floor map, kitchen
-- kitchen   : kitchen only
-- ============================================================================

ALTER TABLE profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
ALTER TABLE profiles
  ADD CONSTRAINT profiles_role_check
  CHECK (role IN ('owner', 'admin', 'sub_admin', 'manager', 'staff', 'kitchen'));

-- Owner, admin and sub-admin share the management screens.
CREATE OR REPLACE FUNCTION public.is_manager_level()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND role IN ('owner', 'admin', 'sub_admin')
      AND is_active = true
  );
$$;

-- Staff list: managers see every profile.
DROP POLICY IF EXISTS "profiles_select_manager" ON profiles;
CREATE POLICY "profiles_select_manager" ON profiles
  FOR SELECT USING (public.is_manager_level());

-- Staff edits: managers can edit staff rows, but only the owner can grant the
-- owner role or edit an owner profile.
DROP POLICY IF EXISTS "profiles_update_manager" ON profiles;
CREATE POLICY "profiles_update_manager" ON profiles
  FOR UPDATE
  USING (public.is_manager_level())
  WITH CHECK (
    public.is_manager_level()
    AND (role <> 'owner' OR public.is_owner())
  );

-- Cafe settings: managers can save the non-pricing fields.
DROP POLICY IF EXISTS "cafe_settings_update_manager" ON cafe_settings;
CREATE POLICY "cafe_settings_update_manager" ON cafe_settings
  FOR UPDATE USING (public.is_manager_level())
  WITH CHECK (public.is_manager_level());

-- Stations, games and menu: managers can add and edit. Delete stays owner-only.
DROP POLICY IF EXISTS "stations_insert_manager" ON stations;
CREATE POLICY "stations_insert_manager" ON stations
  FOR INSERT WITH CHECK (public.is_manager_level());
DROP POLICY IF EXISTS "stations_update_manager" ON stations;
CREATE POLICY "stations_update_manager" ON stations
  FOR UPDATE USING (public.is_manager_level())
  WITH CHECK (public.is_manager_level());

DROP POLICY IF EXISTS "games_catalog_insert_manager" ON games_catalog;
CREATE POLICY "games_catalog_insert_manager" ON games_catalog
  FOR INSERT WITH CHECK (public.is_manager_level());
DROP POLICY IF EXISTS "games_catalog_update_manager" ON games_catalog;
CREATE POLICY "games_catalog_update_manager" ON games_catalog
  FOR UPDATE USING (public.is_manager_level())
  WITH CHECK (public.is_manager_level());

DROP POLICY IF EXISTS "menu_items_insert_manager" ON menu_items;
CREATE POLICY "menu_items_insert_manager" ON menu_items
  FOR INSERT WITH CHECK (public.is_manager_level());
DROP POLICY IF EXISTS "menu_items_update_manager" ON menu_items;
CREATE POLICY "menu_items_update_manager" ON menu_items
  FOR UPDATE USING (public.is_manager_level())
  WITH CHECK (public.is_manager_level());

-- Audit log and feedback: managers can read them. Each table is skipped when
-- it does not exist yet, so this file also runs on an older database.
DO $$
BEGIN
  IF to_regclass('public.audit_logs') IS NOT NULL THEN
    DROP POLICY IF EXISTS "audit_logs_select_manager" ON audit_logs;
    CREATE POLICY "audit_logs_select_manager" ON audit_logs
      FOR SELECT USING (public.is_manager_level());
  END IF;

  IF to_regclass('public.feedback') IS NOT NULL THEN
    DROP POLICY IF EXISTS "feedback_select_manager" ON feedback;
    CREATE POLICY "feedback_select_manager" ON feedback
      FOR SELECT USING (public.is_manager_level());
  END IF;
END $$;
