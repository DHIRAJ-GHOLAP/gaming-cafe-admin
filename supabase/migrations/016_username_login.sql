-- ============================================================================
-- 016: Username login support
-- ============================================================================
-- Allows staff to sign in with a short username (e.g. "vidhi") instead of
-- their full email address. The username defaults to the local part of the
-- email and can be changed per staff member.
-- ============================================================================

ALTER TABLE profiles ADD COLUMN IF NOT EXISTS username TEXT;

-- Backfill existing rows from the auth user's email local part.
UPDATE profiles p
SET username = lower(split_part(u.email, '@', 1))
FROM auth.users u
WHERE p.id = u.id
  AND (p.username IS NULL OR btrim(p.username) = '');

-- Normalize any stray whitespace/casing.
UPDATE profiles SET username = lower(btrim(username)) WHERE username IS NOT NULL;

-- Case-insensitive uniqueness (NULL allowed).
CREATE UNIQUE INDEX IF NOT EXISTS profiles_username_unique
  ON profiles (lower(username))
  WHERE username IS NOT NULL;

-- Keep the auto-profile trigger in sync so direct signups get a username.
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

  INSERT INTO public.profiles (id, full_name, username, role, max_discount_percent, can_apply_discount, is_active)
  VALUES (
    NEW.id,
    COALESCE(NULLIF(NEW.raw_user_meta_data->>'full_name', ''), split_part(NEW.email, '@', 1), 'Staff'),
    COALESCE(NULLIF(lower(btrim(NEW.raw_user_meta_data->>'username')), ''), lower(split_part(NEW.email, '@', 1))),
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