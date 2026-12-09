import type {
  CafeSettings,
  Customer,
  Session,
  Station,
  Game,
  MenuItem,
  Profile,
} from "../types/database";
import { supabase, hasSupabaseEnv } from "./supabase/client";
import { demoDb, demoId } from "./demo/store";
import { getSessionContext } from "./auth";
import { computeCharges } from "./billing";

export type FoodOrderRow = {
  id: string;
  session_id: string;
  menu_item_id: string | null;
  item_name_snapshot: string;
  qty: number;
  unit_price_snapshot: number;
  line_total: number;
  created_at: string;
};

export type Mode = "supabase" | "demo";

export function currentMode(): Mode {
  return hasSupabaseEnv() ? "supabase" : "demo";
}

export function isDemoMode() {
  return currentMode() === "demo";
}

const DEFAULT_SETTINGS: Omit<CafeSettings, "updated_at"> = {
  id: 1,
  cafe_name: "Gaming Cafe",
  maps_url: "",
  default_booking_reminder: "Please bring your own headphones and arrive 5 mins early.",
  currency_symbol: "₹",
  opening_cash_balance: 0,
  opening_bank_balance: 0,
  whatsapp_cloud_enabled: false,
};

export async function getSettings(): Promise<CafeSettings> {
  if (currentMode() === "demo") return demoDb().settings;
  const { data } = await supabase!.from("cafe_settings").select("*").eq("id", 1).maybeSingle<CafeSettings>();
  return data ?? { ...DEFAULT_SETTINGS, updated_at: new Date().toISOString() };
}

export async function listStations(includeInactive = false): Promise<Station[]> {
  if (currentMode() === "demo") {
    const rows = demoDb().stations.slice();
    return rows
      .filter((s) => includeInactive || s.is_active)
      .sort((a, b) => a.grid_order - b.grid_order || a.slot_number - b.slot_number);
  }
  const sb = supabase!;
  let query = sb.from("stations").select("*");
  if (!includeInactive) query = query.eq("is_active", true);
  const { data } = await query.order("grid_order", { ascending: true }).order("slot_number", { ascending: true });
  return (data ?? []) as Station[];
}

export async function listGames(includeInactive = false): Promise<Game[]> {
  if (currentMode() === "demo") {
    return demoDb()
      .games.filter((g) => includeInactive || g.is_active)
      .sort((a, b) => a.title.localeCompare(b.title));
  }
  const sb = supabase!;
  let query = sb.from("games_catalog").select("*");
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
  const sb = supabase!;
  let query = sb.from("menu_items").select("*");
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
  const sb = supabase!;
  let query = sb.from("sessions").select("*");
  if (Array.isArray(status)) query = query.in("status", status);
  else if (status) query = query.eq("status", status);
  const { data } = await query.order("started_at", { ascending: false });
  return (data ?? []) as Session[];
}

export async function getSessionById(id: string): Promise<Session | null> {
  if (currentMode() === "demo") {
    return demoDb().sessions.find((s) => s.id === id) ?? null;
  }
  const { data } = await supabase!.from("sessions").select("*").eq("id", id).maybeSingle<Session>();
  return data ?? null;
}

export async function listCustomers(): Promise<Customer[]> {
  if (currentMode() === "demo") {
    return demoDb().customers.slice().sort((a, b) => a.phone.localeCompare(b.phone));
  }
  const { data } = await supabase!.from("customers").select("*").order("created_at", { ascending: false });
  return (data ?? []) as Customer[];
}

export async function listFoodOrders(sessionId: string): Promise<FoodOrderRow[]> {
  if (currentMode() === "demo") {
    return (demoDb() as any).foodOrders
      .filter((o: any) => o.session_id === sessionId)
      .slice()
      .sort((a: any, b: any) => a.created_at.localeCompare(b.created_at));
  }
  const { data } = await supabase!.from("session_food_orders").select("*").eq("session_id", sessionId);
  return (data ?? []) as FoodOrderRow[];
}

export async function listSessionsByPhone(phone: string): Promise<Session[]> {
  if (currentMode() === "demo") {
    return demoDb().sessions.filter((s) => s.customer_phone === phone).sort((a, b) => b.started_at.localeCompare(a.started_at));
  }
  const { data } = await supabase!.from("sessions").select("*").eq("customer_phone", phone).order("started_at", { ascending: false });
  return (data ?? []) as Session[];
}

const NOW = () => new Date().toISOString();

export async function startSession(args: {
  stationId: string;
  phone: string;
  name?: string;
  extraControllers?: number;
  expectedMinutes?: number | null;
  gameIds?: string[];
  notes?: string;
}): Promise<{ ok?: string; error?: string }> {
  const ctx = await getSessionContext();
  if (!ctx) return { error: "Not signed in." };
  if (!ctx.profile.is_active) return { error: "This account is deactivated." };

  if (currentMode() === "demo") {
    const db = demoDb();
    const station = db.stations.find((s) => s.id === args.stationId);
    if (!station) return { error: "Station not found." };
    const live = db.sessions.find((s) => s.station_id === args.stationId && (s.status === "active" || s.status === "paused"));
    if (live) return { error: "This station already has a live session." };
    if (!args.phone) return { error: "Customer phone is required." };
    if (!db.customers.some((c) => c.phone === args.phone)) {
      db.customers.push({ phone: args.phone, name: args.name || null, notes: null, created_at: NOW() });
    } else if (args.name) {
      const c = db.customers.find((c) => c.phone === args.phone);
      if (c && !c.name) c.name = args.name;
    }
    const expectedEnd =
      args.expectedMinutes && args.expectedMinutes > 0
        ? new Date(Date.now() + args.expectedMinutes * 60_000).toISOString()
        : null;
    db.sessions.push({
      id: demoId("ss"),
      station_id: args.stationId,
      customer_phone: args.phone,
      customer_name: args.name || null,
      started_at: NOW(),
      expected_end_at: expectedEnd,
      actual_end_at: null,
      paused_at: null,
      total_paused_seconds: 0,
      status: "active",
      hourly_rate_snapshot: station.hourly_rate,
      extra_controllers: args.extraControllers ?? 0,
      extra_controller_rate_snapshot: station.extra_controller_rate,
      game_ids: args.gameIds ?? [],
      discount_type: "flat",
      discount_value: 0,
      discount_reason: null,
      gaming_subtotal: 0,
      food_subtotal: 0,
      final_total: 0,
      amount_paid: 0,
      notes: args.notes || null,
      created_by: ctx.profile.id,
      closed_by: null,
      group_id: null,
      payment_mode: null,
      created_at: NOW(),
    });
    return { ok: "Session started." };
  }

  const sb = supabase!;
  await sb.from("customers").upsert({ phone: args.phone, name: args.name || null }, { onConflict: "phone" });
  const { data: station } = await sb
    .from("stations")
    .select("hourly_rate, extra_controller_rate")
    .eq("id", args.stationId)
    .maybeSingle<{ hourly_rate: number; extra_controller_rate: number }>();
  if (!station) return { error: "Station not found." };
  const expectedEnd =
    args.expectedMinutes && args.expectedMinutes > 0
      ? new Date(Date.now() + args.expectedMinutes * 60_000).toISOString()
      : null;
  const { error: dbError } = await sb.from("sessions").insert({
    station_id: args.stationId,
    customer_phone: args.phone,
    customer_name: args.name || null,
    started_at: NOW(),
    expected_end_at: expectedEnd,
    hourly_rate_snapshot: station.hourly_rate,
    extra_controllers: args.extraControllers ?? 0,
    extra_controller_rate_snapshot: station.extra_controller_rate,
    game_ids: args.gameIds ?? [],
    notes: args.notes || null,
    created_by: ctx.profile.id,
  });
  if (dbError) return { error: dbError.message };
  return { ok: "Session started." };
}

export async function addFood(args: { sessionId: string; menuItemId: string; qty: number }): Promise<{ ok?: string; error?: string }> {
  const ctx = await getSessionContext();
  if (!ctx) return { error: "Not signed in." };

  if (currentMode() === "demo") {
    const db = demoDb();
    const session = db.sessions.find((s) => s.id === args.sessionId);
    const item = db.menu.find((m) => m.id === args.menuItemId);
    if (!session || !item) return { error: "Not found." };
    const lineTotal = item.price * args.qty;
    (db as any).foodOrders.push({
      id: demoId("fo"),
      session_id: args.sessionId,
      menu_item_id: args.menuItemId,
      item_name_snapshot: item.name,
      qty: args.qty,
      unit_price_snapshot: item.price,
      line_total: Math.round(lineTotal * 100) / 100,
      created_at: NOW(),
    });
    session.food_subtotal = Math.round((session.food_subtotal + lineTotal) * 100) / 100;
    if (item.stock_qty !== null) item.stock_qty = Math.max(0, item.stock_qty - args.qty);
    return { ok: "Food added." };
  }

  const sb = supabase!;
  const { data: item } = await sb
    .from("menu_items")
    .select("price, stock_qty, name")
    .eq("id", args.menuItemId)
    .maybeSingle<{ price: number; stock_qty: number | null; name: string }>();
  if (!item) return { error: "Menu item not found." };
  const { error: dbError } = await sb.from("session_food_orders").insert({
    session_id: args.sessionId,
    menu_item_id: args.menuItemId,
    item_name_snapshot: item.name,
    qty: args.qty,
    unit_price_snapshot: item.price,
  });
  if (dbError) return { error: dbError.message };
  const { data: orders } = await sb.from("session_food_orders").select("line_total").eq("session_id", args.sessionId);
  const total = (orders ?? []).reduce((s: number, o: { line_total: number }) => s + Number(o.line_total), 0);
  await sb.from("sessions").update({ food_subtotal: total }).eq("id", args.sessionId);
  if (item.stock_qty !== null) {
    await sb.from("menu_items").update({ stock_qty: Math.max(0, item.stock_qty - args.qty) }).eq("id", args.menuItemId);
  }
  return { ok: "Food added." };
}

export async function closeSession(args: {
  sessionId: string;
  discountType?: "flat" | "percent";
  discountValue?: number;
  discountReason?: string;
  paymentMode?: Session["payment_mode"];
  groupWith?: string[];
}): Promise<{ ok?: string; error?: string }> {
  const ctx = await getSessionContext();
  if (!ctx) return { error: "Not signed in." };

  const dbSession = await getSessionById(args.sessionId);
  if (!dbSession) return { error: "Session not found." };
  if (dbSession.status === "completed" || dbSession.status === "cancelled") return { error: "Session is already closed." };

  const discountType = args.discountType ?? "flat";
  const discountValue = args.discountValue ?? 0;
  const discountReason = args.discountReason ?? "";
  const paymentMode = args.paymentMode ?? "cash";
  const groupWith = args.groupWith ?? [];

  const groupId = groupWith.length ? dbSession.group_id ?? `grp-${Date.now()}` : dbSession.group_id;

  const all = await listSessions();
  const selected = all.filter((s) => groupWith.includes(s.id));
  const groupMembers: Session[] = groupWith.length ? [dbSession, ...selected] : [];

  if (currentMode() === "demo") {
    const db = demoDb();
    const closeSingle = (target: Session, isPayer: boolean, now: string, groupTotal?: number) => {
      const charges = computeCharges({ ...target, actual_end_at: now, discount_type: discountType, discount_value: discountValue }, Date.parse(now));
      const paid = isPayer ? (groupTotal ?? charges.net) : 0;
      const row = db.sessions.find((x) => x.id === target.id);
      if (!row) return;
      row.actual_end_at = now;
      row.status = "completed";
      if (isPayer) {
        row.discount_type = discountType;
        row.discount_value = discountValue;
        row.discount_reason = discountReason || null;
        row.payment_mode = paymentMode;
      }
      row.gaming_subtotal = charges.gaming + charges.controllers;
      row.food_subtotal = charges.food;
      row.final_total = charges.net;
      row.amount_paid = paid;
      row.closed_by = ctx.profile.id;
      row.group_id = groupId;
    };
    if (groupMembers.length) {
      const now = NOW();
      const groupTotal = groupMembers.reduce((sum, s) => {
        const c = computeCharges({ ...s, actual_end_at: now, discount_type: discountType, discount_value: discountValue }, Date.parse(now));
        return sum + c.net;
      }, 0);
      for (const s of groupMembers) closeSingle(s, s.id === args.sessionId, now, s.id === args.sessionId ? groupTotal : undefined);
      return { ok: `Group of ${groupMembers.length} sessions closed.` };
    }
    closeSingle(dbSession, true, NOW());
    return { ok: "Session closed." };
  }

  const sb = supabase!;
  const closeSingle = async (target: Session, isPayer: boolean, now: string, groupTotal?: number) => {
    const charges = computeCharges({ ...target, actual_end_at: now, discount_type: discountType, discount_value: discountValue }, Date.parse(now));
    const paid = isPayer ? (groupTotal ?? charges.net) : 0;
    const update: Record<string, unknown> = {
      actual_end_at: now,
      status: "completed",
      gaming_subtotal: charges.gaming + charges.controllers,
      food_subtotal: charges.food,
      final_total: charges.net,
      amount_paid: paid,
      closed_by: ctx.profile.id,
      group_id: groupId,
    };
    if (isPayer) {
      update.discount_type = discountType;
      update.discount_value = discountValue;
      update.discount_reason = discountReason || null;
      update.payment_mode = paymentMode;
    }
    await sb.from("sessions").update(update).eq("id", target.id);
  };

  if (groupMembers.length) {
    const now = NOW();
    const groupTotal = groupMembers.reduce((sum, s) => {
      const c = computeCharges({ ...s, actual_end_at: now, discount_type: discountType, discount_value: discountValue }, Date.parse(now));
      return sum + c.net;
    }, 0);
    for (const s of groupMembers) {
      await closeSingle(s, s.id === args.sessionId, now, s.id === args.sessionId ? groupTotal : undefined);
    }
    return { ok: `Group of ${groupMembers.length} sessions closed.` };
  }
  await closeSingle(dbSession, true, NOW());
  return { ok: "Session closed." };
}