# Gaming Cafe Command & Admin Management System

A config-driven, real-time Gaming Cafe Operations & Admin web application built with **Next.js (App Router, TypeScript)**, **Tailwind CSS**, and **Supabase (PostgreSQL, Auth, Realtime, RLS)**.

## Phase 1 Implemented
- **Database Schema & RLS (`supabase/migrations/001_initial_schema.sql`):**
  - All 13 tables (`profiles`, `cafe_settings`, `stations`, `games_catalog`, `menu_items`, `customers`, `sessions`, `session_food_orders`, `bookings`, `expenses`, `balance_sheet_items`, `announcements`, `audit_logs`).
  - Seeded defaults for `cafe_settings` and 5 initial stations (`#1`–`#5`).
  - `is_owner()` & `is_active_staff()` SQL helpers, `enforce_session_rbac()` trigger, strict RLS policies across all tables, and Supabase Realtime enabled.
- **Auth & RBAC:**
  - `/login` staff authentication.
  - `src/proxy.ts` + `src/lib/supabase/middleware.ts` route protection & Owner-only route gating.
  - Role-aware sidebar (`DashboardShell.tsx`) hiding Owner-only routes from `sub_admin`.
- **Owner Settings (`/settings`):**
  - CRUD + reordering for Floor Stations (`#1`–`#N`, zone, category, rates).
  - CRUD for Games Catalog and Food & Snacks Menu.
  - Staff Account creation (`/api/staff`) and discount cap controls.
  - Cafe Identity, Maps URL, Opening Balances, and WhatsApp Defaults.
- **Live Floor Command Dashboard (`/`):**
  - Zone-grouped visual floor layout (`Left`, `Center`, `Right`, `Front`) + flat grid toggle.
  - Top Quick-Jump Slot bar + keyboard shortcuts (`1`–`9`, `Esc`).
  - Color-coded status cards (`EMPTY` Emerald, `OCCUPIED` Rose, `ENDING_SOON` Amber pulsing, `PRE_BOOKED` Sky Blue, `PAUSED` Amber).
  - Server-timestamp timer math (`computeSessionTimer`) + Supabase Realtime live sync.

## Setup Instructions
1. Copy `.env.example` to `.env.local` and fill in your Supabase URL, Anon Key, and Service Role Key:
   ```bash
   cp .env.example .env.local
   ```
2. Run `supabase/migrations/001_initial_schema.sql` in your Supabase SQL Editor.
3. Create your first Owner user in Supabase Authentication (the `on_auth_user_created` trigger automatically promotes the very first user to `owner`).
4. Start the dev server:
   ```bash
   npm run dev
   ```
