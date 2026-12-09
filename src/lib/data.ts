import "server-only";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { DEMO_ROLE_COOKIE } from "@/lib/constants";
import { demoDb } from "@/lib/demo/store";
import {
  PREBOOK_WINDOW_SECONDS,
  parseTs,
  upcomingBooking,
} from "@/lib/billing";
import { hasSupabaseEnv } from "@/lib/supabase/client";
import { supabaseServer } from "@/lib/supabase/server";
import type {
  AuditLog,
  Booking,
  CafeSettings,
  Customer,
  FloorSnapshot,
  Game,
  MenuItem,
  Profile,
  Role,
  Session,
  Station,
} from "@/types/database";

export type Mode = "supabase" | "demo";

export interface SessionContext {
  mode: Mode;
  profile: Profile;
}

export function currentMode(): Mode {
  return hasSupabaseEnv() ? "supabase" : "demo";
}

export function isDemoMode(): boolean {
  return currentMode() === "demo";
}

const DEFAULT_SETTINGS: Omit<CafeSettings, "updated_at"> = {
  id: 1,
  cafe_name: "Gaming Cafe",
  maps_url: "",
  default_booking_reminder:
    "Please bring your own headphones and arrive 5 mins early.",
  currency_symbol: "₹",
  opening_cash_balance: 0,
  opening_bank_balance: 0,
  whatsapp_cloud_enabled: false,
};

/* ------------------------------ session / auth ----------------------------- */

export async function getSessionContext(): Promise<SessionContext | null> {
  if (currentMode() === "demo") {
    const role = (await cookies()).get(DEMO_ROLE_COOKIE)?.value as Role | undefined;
    if (!role || (role !== "owner" && role !== "sub_admin")) return null;
    const db = demoDb();
    const profile = db.profiles.find((p) => p.role === role) ?? db.profiles[0];
    return { mode: "demo", profile };
  }

  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle<Profile>();

  if (!profile) {
    // Auth user exists but has no profile yet (trigger may be pending).
    return {
      mode: "supabase",
      profile: {
        id: user.id,
        full_name: user.email ?? "Staff",
        role: "sub_admin",
        max_discount_percent: 0,
        can_apply_discount: false,
        is_active: false,
        email: user.email,
        created_at: new Date().toISOString(),
      },
    };
  }

  return { mode: "supabase", profile: { ...profile, email: user.email } };
}

export async function requireProfile(): Promise<SessionContext> {
  const ctx = await getSessionContext();
  if (!ctx) redirect("/login");
  return ctx;
}

export async function requireOwner(): Promise<SessionContext> {
  const ctx = await requireProfile();
  if (ctx.profile.role !== "owner") redirect("/");
  return ctx;
}

/* -------------------------------- settings -------------------------------- */

export async function getSettings(): Promise<CafeSettings> {
  if (currentMode() === "demo") return demoDb().settings;

  const supabase = await supabaseServer();
  const { data } = await supabase
    .from("cafe_settings")
    .select("*")
    .eq("id", 1)
    .maybeSingle<CafeSettings>();

  return data ?? { ...DEFAULT_SETTINGS, updated_at: new Date().toISOString() };
}

/* -------------------------------- catalog --------------------------------- */

export async function listStations(includeInactive = false): Promise<Station[]> {
  if (currentMode() === "demo") {
    const rows = demoDb().stations.slice();
    return rows
      .filter((s) => includeInactive || s.is_active)
      .sort((a, b) => a.grid_order - b.grid_order || a.slot_number - b.slot_number);
  }

  const supabase = await supabaseServer();
  let query = supabase.from("stations").select("*");
  if (!includeInactive) query = query.eq("is_active", true);
  const { data } = await query
    .order("grid_order", { ascending: true })
    .order("slot_number", { ascending: true });
  return (data ?? []) as Station[];
}

export async function listGames(includeInactive = false): Promise<Game[]> {
  if (currentMode() === "demo") {
    return demoDb()
      .games.filter((g) => includeInactive || g.is_active)
      .sort((a, b) => a.title.localeCompare(b.title));
  }

  const supabase = await supabaseServer();
  let query = supabase.from("games_catalog").select("*");
  if (!includeInactive) query = query.eq("is_active", true);
  const { data } = await query.order("title", { ascending: true });
  return (data ?? []) as Game[];
}

export async function listMenuItems(includeInactive = false): Promise<MenuItem[]> {
  if (currentMode() === "demo") {
    return demoDb()
      .menu.filter((m) => includeInactive || m.is_active)
      .sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
  }

  const supabase = await supabaseServer();
  let query = supabase.from("menu_items").select("*");
  if (!includeInactive) query = query.eq("is_active", true);
  const { data } = await query.order("category").order("name");
  return (data ?? []) as MenuItem[];
}

export async function listSessions(status?: Session["status"] | Session["status"][]): Promise<Session[]> {
  if (currentMode() === "demo") {
    const db = demoDb();
    const wanted = Array.isArray(status) ? status : status ? [status] : null;
    return db.sessions
      .filter((s) => (wanted ? wanted.includes(s.status) : true))
      .slice()
      .sort((a, b) => b.started_at.localeCompare(a.started_at));
  }
  const supabase = await supabaseServer();
  let query = supabase.from("sessions").select("*");
  if (Array.isArray(status)) query = query.in("status", status);
  else if (status) query = query.eq("status", status);
  const { data } = await query.order("started_at", { ascending: false });
  return (data ?? []) as Session[];
}

export async function getSessionById(id: string): Promise<Session | null> {
  if (currentMode() === "demo") {
    return demoDb().sessions.find((s) => s.id === id) ?? null;
  }
  const supabase = await supabaseServer();
  const { data } = await supabase.from("sessions").select("*").eq("id", id).maybeSingle<Session>();
  return data ?? null;
}

export async function listCustomers(): Promise<Customer[]> {
  if (currentMode() === "demo") {
    return demoDb().customers.slice().sort((a, b) => a.phone.localeCompare(b.phone));
  }
  const supabase = await supabaseServer();
  const { data } = await supabase.from("customers").select("*").order("created_at", { ascending: false });
  return (data ?? []) as Customer[];
}

export async function listFoodOrders(sessionId: string): Promise<{
  id: string;
  session_id: string;
  menu_item_id: string | null;
  item_name_snapshot: string;
  qty: number;
  unit_price_snapshot: number;
  line_total: number;
  created_at: string;
}[]> {
  if (currentMode() === "demo") {
    return demoDb()
      .foodOrders.filter((o) => o.session_id === sessionId)
      .slice()
      .sort((a, b) => a.created_at.localeCompare(b.created_at)) as any;
  }
  const supabase = await supabaseServer();
  const { data } = await supabase
    .from("session_food_orders")
    .select("*")
    .eq("session_id", sessionId);
  return (data ?? []) as any;
}

export async function listSessionsByPhone(phone: string): Promise<Session[]> {
  if (currentMode() === "demo") {
    return demoDb().sessions.filter((s) => s.customer_phone === phone).sort((a, b) => b.started_at.localeCompare(a.started_at));
  }
  const supabase = await supabaseServer();
  const { data } = await supabase
    .from("sessions")
    .select("*")
    .eq("customer_phone", phone)
    .order("started_at", { ascending: false });
  return (data ?? []) as Session[];
}

export async function listStaff(): Promise<Profile[]> {
  if (currentMode() === "demo") {
    return demoDb().profiles.slice().sort((a, b) => a.role.localeCompare(b.role));
  }

  const supabase = await supabaseServer();
  const { data } = await supabase
    .from("profiles")
    .select("*")
    .order("created_at", { ascending: true });
  return (data ?? []) as Profile[];
}

/* ------------------------------ live floor -------------------------------- */

export async function getFloorSnapshot(): Promise<FloorSnapshot> {
  const nowMs = Date.now();

  if (currentMode() === "demo") {
    const db = demoDb();
    const bookings = db.bookings.filter((b) => {
      if (b.status !== "confirmed" && b.status !== "checked_in") return false;
      const start = parseTs(b.start_time);
      const end = parseTs(b.end_time);
      if (start === null || end === null) return false;
      return start - nowMs <= PREBOOK_WINDOW_SECONDS * 1000 && end >= nowMs;
    });

    return {
      settings: db.settings,
      stations: db.stations
        .filter((s) => s.is_active)
        .sort((a, b) => a.grid_order - b.grid_order || a.slot_number - b.slot_number),
      sessions: db.sessions.filter((s) => s.status === "active" || s.status === "paused"),
      bookings,
      games: db.games.filter((g) => g.is_active),
      server_time: new Date(nowMs).toISOString(),
    };
  }

  const supabase = await supabaseServer();
  const [settings, stationsRes, sessionsRes, bookingsRes, gamesRes] = await Promise.all([
    getSettings(),
    supabase
      .from("stations")
      .select("*")
      .eq("is_active", true)
      .order("grid_order", { ascending: true })
      .order("slot_number", { ascending: true }),
    supabase.from("sessions").select("*").in("status", ["active", "paused"]),
    supabase
      .from("bookings")
      .select("*")
      .in("status", ["confirmed", "checked_in"])
      .gte("end_time", new Date(nowMs - 60 * 60 * 1000).toISOString())
      .lte("start_time", new Date(nowMs + 24 * 60 * 60 * 1000).toISOString()),
    supabase.from("games_catalog").select("*").eq("is_active", true).order("title"),
  ]);

  const stations = ((stationsRes.data ?? []) as Station[]).slice();
  const sessions = (sessionsRes.data ?? []) as Session[];
  const bookings = ((bookingsRes.data ?? []) as Booking[]).filter(
    (b) => upcomingBooking([b], b.station_id, nowMs) !== null,
  );

  return {
    settings,
    stations,
    sessions,
    bookings,
    games: (gamesRes.data ?? []) as Game[],
    server_time: new Date(nowMs).toISOString(),
  };
}

/* -------------------------------- audit log ------------------------------- */

export async function listAuditLogs(limit = 100): Promise<AuditLog[]> {
  if (currentMode() === "demo") {
    return demoDb()
      .auditLogs.slice()
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, limit);
  }
  const supabase = await supabaseServer();
  const { data } = await supabase
    .from("audit_logs")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(limit);
  return (data ?? []) as AuditLog[];
}
