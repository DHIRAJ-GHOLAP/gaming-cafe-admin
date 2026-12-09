-- ============================================================================
-- Gaming Cafe Command & Admin Management System
-- 001_initial_schema.sql
--
-- Run order: enable extensions -> tables -> helpers -> RLS -> triggers -> seeds.
-- Every table is RLS-locked. Owners bypass the per-row checks via is_owner();
-- Sub-Admins are limited to operational rows (live floor, sessions, food,
-- bookings, customers) and can never read finance, audit or staff settings.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ----------------------------------------------------------------------------
-- 1. Staff profiles & RBAC
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('owner', 'sub_admin')) DEFAULT 'sub_admin',
  max_discount_percent NUMERIC(5,2) NOT NULL DEFAULT 10.00
    CHECK (max_discount_percent >= 0 AND max_discount_percent <= 100),
  can_apply_discount BOOLEAN NOT NULL DEFAULT true,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 2. Cafe global settings (single row, id = 1)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS cafe_settings (
  id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  cafe_name TEXT NOT NULL DEFAULT 'Gaming Cafe',
  maps_url TEXT NOT NULL DEFAULT '',
  default_booking_reminder TEXT NOT NULL DEFAULT
    'Please bring your own headphones and arrive 5 mins early.',
  currency_symbol TEXT NOT NULL DEFAULT '₹',
  opening_cash_balance NUMERIC(12,2) NOT NULL DEFAULT 0,
  opening_bank_balance NUMERIC(12,2) NOT NULL DEFAULT 0,
  whatsapp_cloud_enabled BOOLEAN NOT NULL DEFAULT false,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 3. Stations / slots — the config-driven floor map
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS stations (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  slot_number INT UNIQUE NOT NULL CHECK (slot_number > 0),
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('driving_sim', 'ps5', 'rc_zone', 'other')),
  floor_zone TEXT NOT NULL CHECK (floor_zone IN ('left', 'center', 'right', 'front')) DEFAULT 'center',
  grid_order INT NOT NULL DEFAULT 0,
  hourly_rate NUMERIC(10,2) NOT NULL DEFAULT 200.00 CHECK (hourly_rate >= 0),
  extra_controller_rate NUMERIC(10,2) NOT NULL DEFAULT 50.00 CHECK (extra_controller_rate >= 0),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS stations_order_idx ON stations (grid_order, slot_number);

-- ----------------------------------------------------------------------------
-- 4. Games catalog
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS games_catalog (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  title TEXT UNIQUE NOT NULL,
  platform TEXT NOT NULL DEFAULT 'PS5',
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 5. Food & beverage menu
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS menu_items (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Snacks',
  price NUMERIC(10,2) NOT NULL CHECK (price >= 0),
  stock_qty INT DEFAULT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 6. Customers (phone-first identity, name optional)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS customers (
  phone TEXT PRIMARY KEY,
  name TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 7. Sessions (live + history) — all timers are server timestamps
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS sessions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  station_id UUID NOT NULL REFERENCES stations(id) ON DELETE RESTRICT,
  customer_phone TEXT NOT NULL REFERENCES customers(phone) ON DELETE RESTRICT,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expected_end_at TIMESTAMPTZ,
  actual_end_at TIMESTAMPTZ,
  paused_at TIMESTAMPTZ,
  total_paused_seconds INT NOT NULL DEFAULT 0 CHECK (total_paused_seconds >= 0),
  status TEXT NOT NULL CHECK (status IN ('active', 'paused', 'completed', 'cancelled')) DEFAULT 'active',
  hourly_rate_snapshot NUMERIC(10,2) NOT NULL CHECK (hourly_rate_snapshot >= 0),
  extra_controllers INT NOT NULL DEFAULT 0 CHECK (extra_controllers >= 0),
  extra_controller_rate_snapshot NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (extra_controller_rate_snapshot >= 0),
  game_ids UUID[] NOT NULL DEFAULT '{}',
  discount_type TEXT CHECK (discount_type IN ('flat', 'percent')) DEFAULT 'flat',
  discount_value NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (discount_value >= 0),
  discount_reason TEXT,
  gaming_subtotal NUMERIC(10,2) NOT NULL DEFAULT 0,
  food_subtotal NUMERIC(10,2) NOT NULL DEFAULT 0,
  final_total NUMERIC(10,2) NOT NULL DEFAULT 0,
  amount_paid NUMERIC(10,2) NOT NULL DEFAULT 0,
  payment_splits JSONB NOT NULL DEFAULT '[]'::jsonb,
  notes TEXT,
  created_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  closed_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (expected_end_at IS NULL OR expected_end_at > started_at)
);
CREATE INDEX IF NOT EXISTS sessions_station_live_idx ON sessions (station_id, status);
CREATE INDEX IF NOT EXISTS sessions_phone_idx ON sessions (customer_phone);
CREATE INDEX IF NOT EXISTS sessions_history_idx ON sessions (actual_end_at DESC);

-- One live (active/paused) session per station, enforced by the database.
CREATE UNIQUE INDEX IF NOT EXISTS sessions_one_live_per_station
  ON sessions (station_id) WHERE status IN ('active', 'paused');

-- ----------------------------------------------------------------------------
-- 8. Session food orders
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS session_food_orders (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  session_id UUID NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  menu_item_id UUID REFERENCES menu_items(id) ON DELETE SET NULL,
  item_name_snapshot TEXT NOT NULL,
  qty INT NOT NULL CHECK (qty > 0),
  unit_price_snapshot NUMERIC(10,2) NOT NULL CHECK (unit_price_snapshot >= 0),
  line_total NUMERIC(10,2) GENERATED ALWAYS AS (qty * unit_price_snapshot) STORED,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS food_orders_session_idx ON session_food_orders (session_id);

-- ----------------------------------------------------------------------------
-- 9. Pre-bookings
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS bookings (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  station_id UUID NOT NULL REFERENCES stations(id) ON DELETE RESTRICT,
  customer_phone TEXT NOT NULL REFERENCES customers(phone) ON DELETE RESTRICT,
  start_time TIMESTAMPTZ NOT NULL,
  end_time TIMESTAMPTZ NOT NULL,
  custom_reminder TEXT,
  notes TEXT,
  status TEXT NOT NULL CHECK (status IN ('confirmed', 'checked_in', 'completed', 'cancelled', 'no_show')) DEFAULT 'confirmed',
  whatsapp_sent BOOLEAN NOT NULL DEFAULT false,
  created_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (end_time > start_time)
);
CREATE INDEX IF NOT EXISTS bookings_station_time_idx ON bookings (station_id, start_time);

-- ----------------------------------------------------------------------------
-- 10. Operating expenses (owner only)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS expenses (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  expense_date DATE NOT NULL DEFAULT CURRENT_DATE,
  category TEXT NOT NULL CHECK (category IN (
    'Rent', 'Electricity', 'Internet', 'Staff Salary', 'Game Purchases',
    'Maintenance', 'Snack Restock', 'Misc'
  )),
  description TEXT NOT NULL,
  amount NUMERIC(10,2) NOT NULL CHECK (amount >= 0),
  payment_mode TEXT NOT NULL CHECK (payment_mode IN ('cash', 'upi_bank')) DEFAULT 'cash',
  created_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS expenses_date_idx ON expenses (expense_date DESC);

-- ----------------------------------------------------------------------------
-- 11. Manual balance-sheet items (owner only)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS balance_sheet_items (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  entry_type TEXT NOT NULL CHECK (entry_type IN ('asset', 'liability', 'equity')),
  label TEXT NOT NULL,
  amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 12. WhatsApp broadcast announcements (owner only)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS announcements (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  title TEXT NOT NULL,
  message_body TEXT NOT NULL,
  audience_filter TEXT NOT NULL DEFAULT 'all'
    CHECK (audience_filter IN ('all', 'active_30d', 'high_spenders')),
  recipient_count INT NOT NULL DEFAULT 0,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES profiles(id) ON DELETE SET NULL
);

-- ----------------------------------------------------------------------------
-- 13. Immutable audit trail
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  actor_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_table TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  old_value JSONB,
  new_value JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS audit_logs_created_idx ON audit_logs (created_at DESC);

-- ----------------------------------------------------------------------------
-- Helpers
-- ----------------------------------------------------------------------------

-- is_owner() reads profiles without triggering RLS recursion.
CREATE OR REPLACE FUNCTION public.is_owner()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.role = 'owner'
      AND p.is_active = true
  );
$$;

-- Any active staff member (owner or sub_admin).
CREATE OR REPLACE FUNCTION public.is_staff()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND p.is_active = true
  );
$$;

REVOKE ALL ON FUNCTION public.is_owner() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_staff() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_owner() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_staff() TO authenticated;

-- New auth users get a Sub-Admin profile automatically. Promote the first
-- owner manually:
--   UPDATE public.profiles SET role = 'owner' WHERE id = '<uuid>';
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, role)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(COALESCE(NEW.email, 'staff'), '@', 1)),
    'sub_admin'
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Staff may log their own audit entries; nobody may edit or delete them.
CREATE OR REPLACE FUNCTION public.audit_logs_immutable()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only';
END;
$$;

CREATE TRIGGER audit_logs_no_update
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.audit_logs_immutable();

-- ----------------------------------------------------------------------------
-- Row Level Security
-- ----------------------------------------------------------------------------
ALTER TABLE profiles            ENABLE ROW LEVEL SECURITY;
ALTER TABLE cafe_settings       ENABLE ROW LEVEL SECURITY;
ALTER TABLE stations            ENABLE ROW LEVEL SECURITY;
ALTER TABLE games_catalog       ENABLE ROW LEVEL SECURITY;
ALTER TABLE menu_items          ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers           ENABLE ROW LEVEL SECURITY;
ALTER TABLE sessions            ENABLE ROW LEVEL SECURITY;
ALTER TABLE session_food_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookings            ENABLE ROW LEVEL SECURITY;
ALTER TABLE expenses            ENABLE ROW LEVEL SECURITY;
ALTER TABLE balance_sheet_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE announcements       ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs          ENABLE ROW LEVEL SECURITY;

-- profiles: read your own row; owners read everyone; owners manage everyone.
DROP POLICY IF EXISTS profiles_select_self ON profiles;
CREATE POLICY profiles_select_self ON profiles
  FOR SELECT TO authenticated
  USING (id = auth.uid() OR public.is_owner());

DROP POLICY IF EXISTS profiles_owner_write ON profiles;
CREATE POLICY profiles_owner_write ON profiles
  FOR UPDATE TO authenticated
  USING (public.is_owner())
  WITH CHECK (public.is_owner());

DROP POLICY IF EXISTS profiles_owner_insert ON profiles;
CREATE POLICY profiles_owner_insert ON profiles
  FOR INSERT TO authenticated
  WITH CHECK (public.is_owner());

DROP POLICY IF EXISTS profiles_owner_delete ON profiles;
CREATE POLICY profiles_owner_delete ON profiles
  FOR DELETE TO authenticated
  USING (public.is_owner());

-- cafe_settings: staff read, owner writes.
DROP POLICY IF EXISTS cafe_settings_read ON cafe_settings;
CREATE POLICY cafe_settings_read ON cafe_settings
  FOR SELECT TO authenticated USING (public.is_staff());

DROP POLICY IF EXISTS cafe_settings_owner_write ON cafe_settings;
CREATE POLICY cafe_settings_owner_write ON cafe_settings
  FOR ALL TO authenticated
  USING (public.is_owner())
  WITH CHECK (public.is_owner());

-- Reference/config tables: staff read, owner writes.
DROP POLICY IF EXISTS stations_read ON stations;
CREATE POLICY stations_read ON stations
  FOR SELECT TO authenticated USING (public.is_staff());

DROP POLICY IF EXISTS stations_owner_write ON stations;
CREATE POLICY stations_owner_write ON stations
  FOR ALL TO authenticated
  USING (public.is_owner())
  WITH CHECK (public.is_owner());

DROP POLICY IF EXISTS games_read ON games_catalog;
CREATE POLICY games_read ON games_catalog
  FOR SELECT TO authenticated USING (public.is_staff());

DROP POLICY IF EXISTS games_owner_write ON games_catalog;
CREATE POLICY games_owner_write ON games_catalog
  FOR ALL TO authenticated
  USING (public.is_owner())
  WITH CHECK (public.is_owner());

DROP POLICY IF EXISTS menu_read ON menu_items;
CREATE POLICY menu_read ON menu_items
  FOR SELECT TO authenticated USING (public.is_staff());

DROP POLICY IF EXISTS menu_owner_write ON menu_items;
CREATE POLICY menu_owner_write ON menu_items
  FOR ALL TO authenticated
  USING (public.is_owner())
  WITH CHECK (public.is_owner());

-- customers: all staff read + upsert (phone-first CRM at the counter).
DROP POLICY IF EXISTS customers_staff_all ON customers;
CREATE POLICY customers_staff_all ON customers
  FOR ALL TO authenticated
  USING (public.is_staff())
  WITH CHECK (public.is_staff());

-- sessions: all staff operate; deletes are owner-only.
DROP POLICY IF EXISTS sessions_staff_select ON sessions;
CREATE POLICY sessions_staff_select ON sessions
  FOR SELECT TO authenticated USING (public.is_staff());

DROP POLICY IF EXISTS sessions_staff_insert ON sessions;
CREATE POLICY sessions_staff_insert ON sessions
  FOR INSERT TO authenticated WITH CHECK (public.is_staff());

DROP POLICY IF EXISTS sessions_staff_update ON sessions;
CREATE POLICY sessions_staff_update ON sessions
  FOR UPDATE TO authenticated
  USING (public.is_staff())
  WITH CHECK (public.is_staff());

DROP POLICY IF EXISTS sessions_owner_delete ON sessions;
CREATE POLICY sessions_owner_delete ON sessions
  FOR DELETE TO authenticated USING (public.is_owner());

-- food orders: staff CRUD, scoped to a session they can see.
DROP POLICY IF EXISTS food_orders_staff_all ON session_food_orders;
CREATE POLICY food_orders_staff_all ON session_food_orders
  FOR ALL TO authenticated
  USING (public.is_staff())
  WITH CHECK (public.is_staff());

-- bookings: staff CRUD.
DROP POLICY IF EXISTS bookings_staff_all ON bookings;
CREATE POLICY bookings_staff_all ON bookings
  FOR ALL TO authenticated
  USING (public.is_staff())
  WITH CHECK (public.is_staff());

-- Finance + audit + broadcasts: owner only. Sub-Admins never see these rows.
DROP POLICY IF EXISTS expenses_owner_all ON expenses;
CREATE POLICY expenses_owner_all ON expenses
  FOR ALL TO authenticated
  USING (public.is_owner())
  WITH CHECK (public.is_owner());

DROP POLICY IF EXISTS balance_owner_all ON balance_sheet_items;
CREATE POLICY balance_owner_all ON balance_sheet_items
  FOR ALL TO authenticated
  USING (public.is_owner())
  WITH CHECK (public.is_owner());

DROP POLICY IF EXISTS announcements_owner_all ON announcements;
CREATE POLICY announcements_owner_all ON announcements
  FOR ALL TO authenticated
  USING (public.is_owner())
  WITH CHECK (public.is_owner());

-- audit_logs: append-only. Staff may insert their own actor rows; only the
-- owner may read. UPDATE/DELETE are blocked by trigger *and* by having no policy.
DROP POLICY IF EXISTS audit_owner_select ON audit_logs;
CREATE POLICY audit_owner_select ON audit_logs
  FOR SELECT TO authenticated USING (public.is_owner());

DROP POLICY IF EXISTS audit_staff_insert ON audit_logs;
CREATE POLICY audit_staff_insert ON audit_logs
  FOR INSERT TO authenticated
  WITH CHECK (public.is_staff() AND actor_id = auth.uid());

-- ----------------------------------------------------------------------------
-- Realtime (live floor sync across counter PC + owner phone)
-- ----------------------------------------------------------------------------
ALTER PUBLICATION supabase_realtime ADD TABLE stations;
ALTER PUBLICATION supabase_realtime ADD TABLE sessions;
ALTER PUBLICATION supabase_realtime ADD TABLE bookings;
ALTER PUBLICATION supabase_realtime ADD TABLE session_food_orders;

-- ----------------------------------------------------------------------------
-- Seed defaults (all editable later from /settings)
-- ----------------------------------------------------------------------------
INSERT INTO cafe_settings (id, cafe_name, maps_url, currency_symbol, default_booking_reminder)
VALUES (
  1,
  'Level Up Gaming Cafe',
  '',
  '₹',
  'Please bring your own headphones and arrive 5 mins early.'
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO stations (slot_number, name, category, floor_zone, grid_order, hourly_rate, extra_controller_rate) VALUES
  (1, 'Driving Simulator 1', 'driving_sim', 'right',  1, 300, 0),
  (2, 'Driving Simulator 2', 'driving_sim', 'right',  2, 300, 0),
  (3, 'PS5 Station 1',       'ps5',         'left',   3, 200, 50),
  (4, 'PS5 Station 2',       'ps5',         'center', 4, 200, 50),
  (5, 'RC Toy Arena',        'rc_zone',     'front',  5, 250, 0)
ON CONFLICT (slot_number) DO NOTHING;

INSERT INTO games_catalog (title, platform) VALUES
  ('EA Sports FC 25', 'PS5'),
  ('Gran Turismo 7', 'PS5'),
  ('Tekken 8', 'PS5'),
  ('Spider-Man 2', 'PS5'),
  ('Mortal Kombat 1', 'PS5'),
  ('Assetto Corsa', 'PC/Sim'),
  ('Mario Kart 8 Deluxe', 'RC/Party')
ON CONFLICT (title) DO NOTHING;

INSERT INTO menu_items (name, category, price) VALUES
  ('Cold Coffee', 'Beverages', 120),
  ('Coke (300ml)', 'Beverages', 60),
  ('Pepsi (300ml)', 'Beverages', 60),
  ('Energy Drink', 'Beverages', 130),
  ('Masala Maggi', 'Snacks', 90),
  ('Peri Peri Fries', 'Snacks', 140),
  ('Veg Sandwich', 'Snacks', 110),
  ('Mineral Water', 'Beverages', 20);
