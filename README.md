# Cafe Command — Gaming Cafe Admin & Operations

Next.js 15 (App Router, TypeScript) + Tailwind + Supabase. Config-driven: stations,
slot numbers, zones, rates, games, menu items and WhatsApp templates all live in the
database and are edited from `/settings`.

**Phase 1 complete:** foundation, auth, RBAC, Owner settings CRUD, live floor dashboard.
Session engine, pre-bookings, finance and audit UI land in Phases 2–4.

## Run locally

```bash
bun install
bun run dev          # http://127.0.0.1:3000
```

Without Supabase credentials the app runs a **local demo store** (in-memory, clearly
flagged "Demo data" in the top bar). Sign in as Owner or Sub-Admin from `/login` to
review the role gating.

## Connect Supabase

1. Create a project at [supabase.com](https://supabase.com).
2. Run `supabase/migrations/001_initial_schema.sql` in the SQL editor (or
   `supabase db push`). It creates all 13 tables, helpers, RLS policies, realtime
   publication and the default seeds (5 stations, games, menu).
3. Copy `.env.example` → `.env.local` and fill:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (only for creating staff accounts from Settings → Staff)
4. Create the first user in Supabase → Authentication → Users, then promote it:

   ```sql
   UPDATE public.profiles SET role = 'owner' WHERE id = '<auth-user-uuid>';
   ```

   Every later signup is created as an inactive-free `sub_admin` by the
   `handle_new_user` trigger; change roles and discount caps in Settings → Staff.

## Security model

- UI gating: `src/lib/permissions.ts` capability matrix (Owner vs Sub-Admin).
- Server actions re-check `role === 'owner'` before any settings write.
- Database: RLS on every table. `expenses`, `balance_sheet_items`, `announcements`,
  `audit_logs` reads and all writes to `stations`, `menu_items`, `games_catalog`,
  `cafe_settings`, `profiles` are limited to `is_owner()`. `audit_logs` is append-only
  (trigger blocks UPDATE/DELETE).
- Every settings/price change is written to `audit_logs` with actor, old and new value.

## Timer integrity

`src/lib/billing.ts` is pure and derives everything from server timestamps:
`started_at`, `expected_end_at`, `paused_at`, `total_paused_seconds`. The floor board
only projects elapsed time from those values, corrected against `server_time` returned
by the server on each fetch, so refreshes and multiple devices stay in sync.
