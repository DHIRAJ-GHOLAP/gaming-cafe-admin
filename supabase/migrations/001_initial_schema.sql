-- Gaming Cafe Command & Admin Management System
-- Migration 001: Core Schema, Seed Data, RBAC & RLS, Realtime

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Staff Profiles & RBAC
CREATE TABLE IF NOT EXISTS profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('owner', 'sub_admin')) DEFAULT 'sub_admin',
  max_discount_percent NUMERIC(5,2) NOT NULL DEFAULT 10.00,
  can_apply_discount BOOLEAN NOT NULL DEFAULT true,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Cafe Global Settings (Editable)
CREATE TABLE IF NOT EXISTS cafe_settings (
  id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  cafe_name TEXT NOT NULL DEFAULT 'Multiverse',
  maps_url TEXT DEFAULT '',
  default_booking_reminder TEXT NOT NULL DEFAULT 'Please bring your own headphones and arrive 5 mins early.',
  currency_symbol TEXT NOT NULL DEFAULT '₹',
  opening_cash_balance NUMERIC(12,2) NOT NULL DEFAULT 0,
  opening_bank_balance NUMERIC(12,2) NOT NULL DEFAULT 0,
  whatsapp_cloud_enabled BOOLEAN NOT NULL DEFAULT false,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Stations / Slots (Config-Driven Floor Map)
CREATE TABLE IF NOT EXISTS stations (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  slot_number INT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('driving_sim', 'ps5', 'rc_zone', 'other')),
  floor_zone TEXT NOT NULL CHECK (floor_zone IN ('left', 'center', 'right', 'front')) DEFAULT 'center',
  grid_order INT NOT NULL DEFAULT 0,
  hourly_rate NUMERIC(10,2) NOT NULL DEFAULT 200.00,
  extra_controller_rate NUMERIC(10,2) NOT NULL DEFAULT 50.00,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Games Catalog (PS5 / Sim Titles)
CREATE TABLE IF NOT EXISTS games_catalog (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  title TEXT UNIQUE NOT NULL,
  platform TEXT NOT NULL DEFAULT 'PS5',
  -- Per-hour rate for this title. When a session has a title priced above the
  -- station rate (e.g. GTA 6 at 199 on a 99/hr PS5), the higher rate applies.
  hourly_rate NUMERIC(10,2) NOT NULL DEFAULT 99,
  is_active BOOLEAN NOT NULL DEFAULT true
);

-- 5. Cafe Food & Beverage Menu
CREATE TABLE IF NOT EXISTS menu_items (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Snacks',
  price NUMERIC(10,2) NOT NULL,
  stock_qty INT DEFAULT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true
);

-- 6. Customers (Phone-First Identity, Name Optional)
CREATE TABLE IF NOT EXISTS customers (
  phone TEXT PRIMARY KEY,
  name TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Live & Historical Sessions
CREATE TABLE IF NOT EXISTS sessions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  station_id UUID NOT NULL REFERENCES stations(id),
  customer_phone TEXT NOT NULL REFERENCES customers(phone),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expected_end_at TIMESTAMPTZ,
  actual_end_at TIMESTAMPTZ,
  paused_at TIMESTAMPTZ,
  total_paused_seconds INT NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('active', 'paused', 'completed', 'cancelled')) DEFAULT 'active',
  hourly_rate_snapshot NUMERIC(10,2) NOT NULL,
  extra_controllers INT NOT NULL DEFAULT 0,
  extra_controller_rate_snapshot NUMERIC(10,2) NOT NULL DEFAULT 0,
  game_ids UUID[] NOT NULL DEFAULT '{}',
  discount_type TEXT CHECK (discount_type IN ('flat', 'percent')) DEFAULT 'flat',
  discount_value NUMERIC(10,2) NOT NULL DEFAULT 0,
  discount_reason TEXT,
  gaming_subtotal NUMERIC(10,2) NOT NULL DEFAULT 0,
  food_subtotal NUMERIC(10,2) NOT NULL DEFAULT 0,
  final_total NUMERIC(10,2) NOT NULL DEFAULT 0,
  amount_paid NUMERIC(10,2) NOT NULL DEFAULT 0,
  payment_splits JSONB NOT NULL DEFAULT '[]'::jsonb,
  notes TEXT,
  created_by UUID REFERENCES profiles(id),
  closed_by UUID REFERENCES profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Session Food Orders
CREATE TABLE IF NOT EXISTS session_food_orders (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  session_id UUID NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  menu_item_id UUID REFERENCES menu_items(id),
  item_name_snapshot TEXT NOT NULL,
  qty INT NOT NULL CHECK (qty > 0),
  unit_price_snapshot NUMERIC(10,2) NOT NULL,
  line_total NUMERIC(10,2) GENERATED ALWAYS AS (qty * unit_price_snapshot) STORED,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. Pre-Bookings
CREATE TABLE IF NOT EXISTS bookings (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  station_id UUID NOT NULL REFERENCES stations(id),
  customer_phone TEXT NOT NULL REFERENCES customers(phone),
  start_time TIMESTAMPTZ NOT NULL,
  end_time TIMESTAMPTZ NOT NULL,
  custom_reminder TEXT,
  notes TEXT,
  status TEXT NOT NULL CHECK (status IN ('confirmed', 'checked_in', 'completed', 'cancelled', 'no_show')) DEFAULT 'confirmed',
  whatsapp_sent BOOLEAN NOT NULL DEFAULT false,
  created_by UUID REFERENCES profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (end_time > start_time)
);

-- 10. Operating Expenses (Owner Only via RLS)
CREATE TABLE IF NOT EXISTS expenses (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  expense_date DATE NOT NULL DEFAULT CURRENT_DATE,
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  amount NUMERIC(10,2) NOT NULL CHECK (amount >= 0),
  payment_mode TEXT NOT NULL CHECK (payment_mode IN ('cash', 'upi_bank')) DEFAULT 'cash',
  created_by UUID REFERENCES profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. Mini Balance Sheet Manual Items (Owner Only via RLS)
CREATE TABLE IF NOT EXISTS balance_sheet_items (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  entry_type TEXT NOT NULL CHECK (entry_type IN ('asset', 'liability', 'equity')),
  label TEXT NOT NULL,
  amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 12. WhatsApp Broadcast Announcements (Owner Only via RLS)
CREATE TABLE IF NOT EXISTS announcements (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  title TEXT NOT NULL,
  message_body TEXT NOT NULL,
  audience_filter TEXT NOT NULL DEFAULT 'all',
  recipient_count INT NOT NULL DEFAULT 0,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES profiles(id)
);

-- 13. Audit Logs (Immutable edit & override trail)
CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  actor_id UUID REFERENCES profiles(id),
  action TEXT NOT NULL,
  entity_table TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  old_value JSONB,
  new_value JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Helpful Indexes
CREATE INDEX IF NOT EXISTS idx_sessions_status ON sessions(status);
CREATE INDEX IF NOT EXISTS idx_sessions_station_status ON sessions(station_id, status);
CREATE INDEX IF NOT EXISTS idx_sessions_customer_phone ON sessions(customer_phone);
CREATE INDEX IF NOT EXISTS idx_bookings_station_window ON bookings(station_id, start_time, end_time);
CREATE INDEX IF NOT EXISTS idx_food_orders_session ON session_food_orders(session_id);
CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses(expense_date);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs(created_at DESC);

-- ============================================================================
-- Seed Default Cafe Settings & 5 Initial Stations
-- ============================================================================
INSERT INTO cafe_settings (id, cafe_name) VALUES (1, 'Multiverse') ON CONFLICT DO NOTHING;
-- Rename the seeded placeholder if the schema was applied before branding was set.
UPDATE cafe_settings SET cafe_name = 'Multiverse' WHERE id = 1 AND cafe_name = 'Gaming Cafe';

-- Room layout: right wall holds the 2 PS5s then the 2 simulators at the far
-- end of the room; the left wall holds 1 PS5 and the RC play area.
INSERT INTO stations (slot_number, name, category, floor_zone, grid_order, hourly_rate, extra_controller_rate) VALUES
  (1, 'Simulator 1', 'driving_sim', 'right', 3, 199, 0),
  (2, 'Simulator 2', 'driving_sim', 'right', 4, 199, 0),
  (3, 'PS5 · Right 1', 'ps5', 'right', 1, 99, 50),
  (4, 'PS5 · Right 2', 'ps5', 'right', 2, 99, 50),
  (5, 'PS5 · Left', 'ps5', 'left', 1, 99, 50),
  (6, 'RC Play Area', 'rc_zone', 'left', 2, 99, 0)
ON CONFLICT (slot_number) DO NOTHING;

-- Premium titles carry their own hourly rate (base 99 matches the PS5 rate).
INSERT INTO games_catalog (title, platform, hourly_rate) VALUES
  ('GTA 6', 'PS5', 199),
  ('God of War', 'PS5', 199)
ON CONFLICT (title) DO NOTHING;

-- ============================================================================
-- Helper Functions for RBAC & Bootstrap
-- ============================================================================
CREATE OR REPLACE FUNCTION public.is_owner()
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
      AND role = 'owner'
      AND is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.is_active_staff()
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
      AND is_active = true
  );
$$;

-- Auto-create profile on auth.users signup/creation if not inserted manually
-- First user ever gets 'owner'; subsequent users default to 'sub_admin'
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  assigned_role TEXT;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.profiles) THEN
    assigned_role := 'owner';
  ELSE
    assigned_role := 'sub_admin';
  END IF;

  INSERT INTO public.profiles (id, full_name, role, max_discount_percent, can_apply_discount, is_active)
  VALUES (
    NEW.id,
    COALESCE(NULLIF(NEW.raw_user_meta_data->>'full_name', ''), split_part(NEW.email, '@', 1), 'Staff'),
    assigned_role,
    CASE WHEN assigned_role = 'owner' THEN 100.00 ELSE 10.00 END,
    true,
    true
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Enforce Sub-Admin discount cap & closed bill immutability at DB layer
CREATE OR REPLACE FUNCTION public.enforce_session_rbac()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  staff_rec RECORD;
  gross_subtotal NUMERIC(10,2);
  effective_discount_pct NUMERIC(10,2);
BEGIN
  -- Allow service role / SQL migrations when auth.uid() is null
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  IF public.is_owner() THEN
    RETURN NEW;
  END IF;

  SELECT role, max_discount_percent, can_apply_discount, is_active
  INTO staff_rec
  FROM public.profiles
  WHERE id = auth.uid();

  IF staff_rec IS NULL OR NOT staff_rec.is_active THEN
    RAISE EXCEPTION 'Inactive or missing staff profile';
  END IF;

  -- Sub-admin cannot modify already closed/cancelled bills
  IF TG_OP = 'UPDATE' AND OLD.status IN ('completed', 'cancelled') THEN
    RAISE EXCEPTION 'Only Owner can edit or void closed sessions';
  END IF;

  -- Sub-admin discount guard
  IF COALESCE(NEW.discount_value, 0) > 0 THEN
    IF NOT staff_rec.can_apply_discount THEN
      RAISE EXCEPTION 'Your account is not permitted to apply discounts';
    END IF;

    IF NEW.discount_type = 'percent' THEN
      IF NEW.discount_value > staff_rec.max_discount_percent THEN
        RAISE EXCEPTION 'Discount exceeds your maximum allowed limit of % percent', staff_rec.max_discount_percent;
      END IF;
    ELSE
      gross_subtotal := COALESCE(NEW.gaming_subtotal, 0) + COALESCE(NEW.food_subtotal, 0);
      IF gross_subtotal > 0 THEN
        effective_discount_pct := (NEW.discount_value / gross_subtotal) * 100;
        IF effective_discount_pct > staff_rec.max_discount_percent THEN
          RAISE EXCEPTION 'Flat discount exceeds your maximum allowed limit of % percent', staff_rec.max_discount_percent;
        END IF;
      ELSIF NEW.discount_value > 0 THEN
        RAISE EXCEPTION 'Cannot apply flat discount when subtotal is zero';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_session_rbac ON sessions;
CREATE TRIGGER trg_enforce_session_rbac
  BEFORE INSERT OR UPDATE ON sessions
  FOR EACH ROW EXECUTE FUNCTION public.enforce_session_rbac();

-- ============================================================================
-- Enable Row Level Security (RLS) on ALL tables
-- ============================================================================
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE cafe_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE stations ENABLE ROW LEVEL SECURITY;
ALTER TABLE games_catalog ENABLE ROW LEVEL SECURITY;
ALTER TABLE menu_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE session_food_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE balance_sheet_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

-- 1. profiles
CREATE POLICY "profiles_select_self_or_owner" ON profiles
  FOR SELECT USING (id = auth.uid() OR public.is_owner());
CREATE POLICY "profiles_insert_owner" ON profiles
  FOR INSERT WITH CHECK (public.is_owner());
CREATE POLICY "profiles_update_owner" ON profiles
  FOR UPDATE USING (public.is_owner()) WITH CHECK (public.is_owner());
CREATE POLICY "profiles_delete_owner" ON profiles
  FOR DELETE USING (public.is_owner());

-- 2. cafe_settings
CREATE POLICY "cafe_settings_select_staff" ON cafe_settings
  FOR SELECT USING (public.is_active_staff());
CREATE POLICY "cafe_settings_insert_owner" ON cafe_settings
  FOR INSERT WITH CHECK (public.is_owner());
CREATE POLICY "cafe_settings_update_owner" ON cafe_settings
  FOR UPDATE USING (public.is_owner()) WITH CHECK (public.is_owner());
CREATE POLICY "cafe_settings_delete_owner" ON cafe_settings
  FOR DELETE USING (public.is_owner());

-- 3. stations
CREATE POLICY "stations_select_staff" ON stations
  FOR SELECT USING (public.is_active_staff());
CREATE POLICY "stations_insert_owner" ON stations
  FOR INSERT WITH CHECK (public.is_owner());
CREATE POLICY "stations_update_owner" ON stations
  FOR UPDATE USING (public.is_owner()) WITH CHECK (public.is_owner());
CREATE POLICY "stations_delete_owner" ON stations
  FOR DELETE USING (public.is_owner());

-- 4. games_catalog
CREATE POLICY "games_catalog_select_staff" ON games_catalog
  FOR SELECT USING (public.is_active_staff());
CREATE POLICY "games_catalog_insert_owner" ON games_catalog
  FOR INSERT WITH CHECK (public.is_owner());
CREATE POLICY "games_catalog_update_owner" ON games_catalog
  FOR UPDATE USING (public.is_owner()) WITH CHECK (public.is_owner());
CREATE POLICY "games_catalog_delete_owner" ON games_catalog
  FOR DELETE USING (public.is_owner());

-- 5. menu_items
CREATE POLICY "menu_items_select_staff" ON menu_items
  FOR SELECT USING (public.is_active_staff());
CREATE POLICY "menu_items_insert_owner" ON menu_items
  FOR INSERT WITH CHECK (public.is_owner());
CREATE POLICY "menu_items_update_owner" ON menu_items
  FOR UPDATE USING (public.is_owner()) WITH CHECK (public.is_owner());
CREATE POLICY "menu_items_delete_owner" ON menu_items
  FOR DELETE USING (public.is_owner());

-- 6. customers
CREATE POLICY "customers_select_staff" ON customers
  FOR SELECT USING (public.is_active_staff());
CREATE POLICY "customers_insert_staff" ON customers
  FOR INSERT WITH CHECK (public.is_active_staff());
CREATE POLICY "customers_update_staff" ON customers
  FOR UPDATE USING (public.is_active_staff()) WITH CHECK (public.is_active_staff());
CREATE POLICY "customers_delete_owner" ON customers
  FOR DELETE USING (public.is_owner());

-- 7. sessions
CREATE POLICY "sessions_select_staff" ON sessions
  FOR SELECT USING (public.is_active_staff());
CREATE POLICY "sessions_insert_staff" ON sessions
  FOR INSERT WITH CHECK (public.is_active_staff());
CREATE POLICY "sessions_update_staff_or_owner" ON sessions
  FOR UPDATE
  USING (
    public.is_owner()
    OR (public.is_active_staff() AND status IN ('active', 'paused'))
  )
  WITH CHECK (
    public.is_owner()
    OR public.is_active_staff()
  );
CREATE POLICY "sessions_delete_owner" ON sessions
  FOR DELETE USING (public.is_owner());

-- 8. session_food_orders
CREATE POLICY "food_orders_select_staff" ON session_food_orders
  FOR SELECT USING (public.is_active_staff());
CREATE POLICY "food_orders_insert_staff" ON session_food_orders
  FOR INSERT WITH CHECK (
    public.is_owner()
    OR (
      public.is_active_staff()
      AND EXISTS (
        SELECT 1 FROM sessions s
        WHERE s.id = session_id AND s.status IN ('active', 'paused')
      )
    )
  );
CREATE POLICY "food_orders_update_staff" ON session_food_orders
  FOR UPDATE USING (
    public.is_owner()
    OR (
      public.is_active_staff()
      AND EXISTS (
        SELECT 1 FROM sessions s
        WHERE s.id = session_id AND s.status IN ('active', 'paused')
      )
    )
  );
CREATE POLICY "food_orders_delete_staff" ON session_food_orders
  FOR DELETE USING (
    public.is_owner()
    OR (
      public.is_active_staff()
      AND EXISTS (
        SELECT 1 FROM sessions s
        WHERE s.id = session_id AND s.status IN ('active', 'paused')
      )
    )
  );

-- 9. bookings
CREATE POLICY "bookings_select_staff" ON bookings
  FOR SELECT USING (public.is_active_staff());
CREATE POLICY "bookings_insert_staff" ON bookings
  FOR INSERT WITH CHECK (public.is_active_staff());
CREATE POLICY "bookings_update_staff" ON bookings
  FOR UPDATE USING (public.is_active_staff()) WITH CHECK (public.is_active_staff());
CREATE POLICY "bookings_delete_owner" ON bookings
  FOR DELETE USING (public.is_owner());

-- 10. expenses (Owner Only)
CREATE POLICY "expenses_owner_all" ON expenses
  FOR ALL USING (public.is_owner()) WITH CHECK (public.is_owner());

-- 11. balance_sheet_items (Owner Only)
CREATE POLICY "balance_sheet_owner_all" ON balance_sheet_items
  FOR ALL USING (public.is_owner()) WITH CHECK (public.is_owner());

-- 12. announcements (Owner Only)
CREATE POLICY "announcements_owner_all" ON announcements
  FOR ALL USING (public.is_owner()) WITH CHECK (public.is_owner());

-- 13. audit_logs (Owner reads, staff inserts own actions, immutable)
CREATE POLICY "audit_logs_select_owner" ON audit_logs
  FOR SELECT USING (public.is_owner());
CREATE POLICY "audit_logs_insert_staff" ON audit_logs
  FOR INSERT WITH CHECK (
    public.is_active_staff() AND (actor_id IS NULL OR actor_id = auth.uid())
  );

-- ============================================================================
-- Enable Supabase Realtime
-- ============================================================================
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE stations;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE sessions;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE session_food_orders;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE bookings;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE cafe_settings;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE games_catalog;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE menu_items;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
