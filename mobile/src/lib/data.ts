import type {
  CafeSettings,
  Customer,
  GameCatalogItem,
  MenuItem,
  Profile,
  Session,
  SessionFoodOrder,
  Station,
} from "../types/database";
import { supabase, hasSupabaseEnv } from "./supabase/client";
import { demoDb, demoId } from "./demo/store";
import { getSessionContext } from "./auth";
import { computeSessionBill, resolveEffectiveHourlyRate } from "./billing";

export type FoodOrderRow = SessionFoodOrder;

export type Mode = "supabase" | "demo";

export function currentMode(): Mode {
  return hasSupabaseEnv() ? "supabase" : "demo";
}

export function isDemoMode() {
  return currentMode() === "demo";
}

const DEFAULT_SETTINGS: Omit<CafeSettings, "updated_at"> = {
  id: 1,
  cafe_name: "Multiverse",
  maps_url: null,
  default_booking_reminder: "Please bring your own headphones and arrive 5 mins early.",
  currency_symbol: "₹",
  opening_cash_balance: 0,
  opening_bank_balance: 0,
  whatsapp_cloud_enabled: false,
  gst_number: null,
  gst_rate: 0,
};

function newId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  // Fallback UUID v4
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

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

export async function listGames(includeInactive = false): Promise<GameCatalogItem[]> {
  if (currentMode() === "demo") {
    return demoDb()
      .games.filter((g) => includeInactive || g.is_active)
      .sort((a, b) => a.title.localeCompare(b.title));
  }
  const sb = supabase!;
  let query = sb.from("games_catalog").select("*");
  if (!includeInactive) query = query.eq("is_active", true);
  const { data } = await query.order("title", { ascending: true });
  return (data ?? []) as GameCatalogItem[];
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

export async function getCustomer(phone: string): Promise<Customer | null> {
  if (currentMode() === "demo") {
    return demoDb().customers.find((c) => c.phone === phone) ?? null;
  }
  const { data } = await supabase!.from("customers").select("*").eq("phone", phone).maybeSingle<Customer>();
  return data ?? null;
}

export async function listCustomers(): Promise<Customer[]> {
  if (currentMode() === "demo") {
    return demoDb().customers.slice().sort((a, b) => a.phone.localeCompare(b.phone));
  }
  const { data } = await supabase!.from("customers").select("*").order("created_at", { ascending: false });
  return (data ?? []) as Customer[];
}

export async function listFoodOrders(sessionId: string): Promise<SessionFoodOrder[]> {
  if (currentMode() === "demo") {
    return demoDb().foodOrders.filter((o) => o.session_id === sessionId).slice().sort((a, b) => a.created_at.localeCompare(b.created_at));
  }
  const { data } = await supabase!.from("session_food_orders").select("*").eq("session_id", sessionId);
  return (data ?? []) as SessionFoodOrder[];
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
  profileId?: string;
}): Promise<{ ok?: string; error?: string; sessionId?: string }> {
  const ctx = await getSessionContext();
  if (!ctx) return { error: "Not signed in." };
  if (!ctx.profile.is_active) return { error: "This account is deactivated." };

  const profileId = args.profileId ?? ctx.profile.id;

  if (currentMode() === "demo") {
    const db = demoDb();
    const station = db.stations.find((s) => s.id === args.stationId);
    if (!station) return { error: "Station not found." };
    const gameRates = (args.gameIds ?? []).map((id) => db.games.find((g) => g.id === id)?.hourly_rate ?? 0);
    const rate = resolveEffectiveHourlyRate(station.hourly_rate, gameRates);
    const live = db.sessions.find((s) => s.station_id === args.stationId && (s.status === "active" || s.status === "paused"));
    if (live) return { error: "This station already has a live session." };
    if (!args.phone) return { error: "Customer phone is required." };
    const cleanPhone = args.phone.replace(/\D/g, "");
    if (!db.customers.some((c) => c.phone === cleanPhone)) {
      db.customers.push({ phone: cleanPhone, name: args.name || null, notes: null, created_at: NOW() });
    } else if (args.name) {
      const c = db.customers.find((c) => c.phone === cleanPhone);
      if (c && !c.name) c.name = args.name;
    }
    const sessionId = newId();
    const expectedEnd = args.expectedMinutes && args.expectedMinutes > 0 ? new Date(Date.now() + args.expectedMinutes * 60_000).toISOString() : null;
    db.sessions.push({
      id: sessionId,
      station_id: args.stationId,
      customer_phone: cleanPhone,
      started_at: NOW(),
      expected_end_at: expectedEnd,
      actual_end_at: null,
      paused_at: null,
      total_paused_seconds: 0,
      grace_hour_used: false,
      status: "active",
      hourly_rate_snapshot: rate,
      extra_controllers: args.extraControllers ?? 0,
      extra_controller_rate_snapshot: station.extra_controller_rate,
      game_ids: args.gameIds ?? [],
      discount_type: null,
      discount_value: 0,
      discount_reason: null,
      gaming_subtotal: 0,
      food_subtotal: 0,
      final_total: 0,
      amount_paid: 0,
      payment_splits: [],
      notes: args.notes || null,
      created_by: profileId,
      closed_by: null,
      refund_amount: 0,
      refund_reason: null,
      refunded_at: null,
      refunded_by: null,
      created_at: NOW(),
    });
    return { ok: "Session started.", sessionId };
  }

  const sb = supabase!;
  const cleanPhone = args.phone.replace(/\D/g, "");
  if (cleanPhone.length < 10) return { error: "Invalid phone number." };
  await sb.from("customers").upsert({ phone: cleanPhone, ...(args.name ? { name: args.name.trim() } : {}) }, { onConflict: "phone" });

  const { data: station } = await sb.from("stations").select("hourly_rate, extra_controller_rate").eq("id", args.stationId).maybeSingle<{ hourly_rate: number; extra_controller_rate: number }>();
  if (!station) return { error: "Station not found." };

  let gameRates: number[] = [];
  if ((args.gameIds ?? []).length > 0) {
    const { data: games } = await sb.from("games_catalog").select("hourly_rate").in("id", args.gameIds as string[]);
    gameRates = (games ?? []).map((g: { hourly_rate: number }) => Number(g.hourly_rate ?? 0));
  }
  const rate = resolveEffectiveHourlyRate(Number(station.hourly_rate ?? 0), gameRates);

  const sessionId = newId();
  const { data: inserted, error: insertError } = await sb
    .from("sessions")
    .upsert(
      {
        id: sessionId,
        station_id: args.stationId,
        customer_phone: cleanPhone,
        hourly_rate_snapshot: rate,
        extra_controllers: args.extraControllers ?? 0,
        extra_controller_rate_snapshot: (args.extraControllers ?? 0) > 0 ? Number(station.extra_controller_rate ?? 0) : 0,
        game_ids: args.gameIds ?? [],
        status: "active",
        created_by: profileId,
      },
      { onConflict: "id" },
    )
    .select("id, started_at")
    .single();
  if (insertError || !inserted) return { error: insertError?.message ?? "session not created" };

  const minutes = Number(args.expectedMinutes ?? 0);
  if (minutes > 0) {
    const expectedEnd = new Date(new Date(inserted.started_at).getTime() + minutes * 60_000).toISOString();
    await sb.from("sessions").update({ expected_end_at: expectedEnd }).eq("id", inserted.id);
  }

  const gameIds = args.gameIds ?? [];
  if (gameIds.length > 0) {
    await sb.from("session_game_events").insert({
      session_id: inserted.id,
      game_id: gameIds[0],
      title_snapshot: null,
      started_at: inserted.started_at,
      created_by: profileId,
    });
  }

  await sb.from("audit_logs").insert({
    actor_id: profileId,
    action: "session.start",
    entity_table: "sessions",
    entity_id: inserted.id,
    old_value: null,
    new_value: { station_id: args.stationId, customer_phone: cleanPhone, minutes, game_ids: gameIds, hourly_rate: rate, offline_replay: true },
  });

  return { ok: "Session started.", sessionId: inserted.id };
}

export async function addFood(args: { sessionId: string; menuItemId: string; qty: number }): Promise<{ ok?: string; error?: string }> {
  const ctx = await getSessionContext();
  if (!ctx) return { error: "Not signed in." };

  if (currentMode() === "demo") {
    const db = demoDb();
    const session = db.sessions.find((s) => s.id === args.sessionId);
    const item = db.menu.find((m) => m.id === args.menuItemId);
    if (!session || !item) return { error: "Not found." };
    const orderId = newId();
    db.foodOrders.push({
      id: orderId,
      session_id: args.sessionId,
      menu_item_id: args.menuItemId,
      item_name_snapshot: item.name,
      qty: args.qty,
      unit_price_snapshot: item.price,
      line_total: item.price * args.qty,
      created_at: NOW(),
    });
    // food_subtotal is generated; update session aggregate manually for demo
    session.food_subtotal = session.food_subtotal + item.price * args.qty;
    if (item.stock_qty !== null) item.stock_qty = Math.max(0, item.stock_qty - args.qty);
    return { ok: "Food added." };
  }

  const sb = supabase!;
  const { data: item } = await sb.from("menu_items").select("price, stock_qty, name").eq("id", args.menuItemId).maybeSingle<{ price: number; stock_qty: number | null; name: string }>();
  if (!item) return { error: "Menu item not found." };

  const orderId = newId();
  const { data: existing } = await sb.from("session_food_orders").select("id").eq("id", orderId).maybeSingle();
  const isNew = !existing;

  const { data: created, error: foodError } = await sb
    .from("session_food_orders")
    .upsert(
      {
        id: orderId,
        session_id: args.sessionId,
        menu_item_id: args.menuItemId,
        item_name_snapshot: item.name,
        qty: args.qty,
        unit_price_snapshot: item.price,
      },
      { onConflict: "id" },
    )
    .select("*")
    .single();
  if (foodError) return { error: foodError.message };

  if (isNew && item.stock_qty !== null && item.stock_qty > 0) {
    await sb.from("menu_items").update({ stock_qty: item.stock_qty - args.qty }).eq("id", args.menuItemId);
  }

  if (created) {
    await sb.from("audit_logs").insert({
      actor_id: ctx.profile.id,
      action: "session.food_add",
      entity_table: "session_food_orders",
      entity_id: created.id,
      old_value: null,
      new_value: { session_id: args.sessionId, item: item.name, qty: args.qty, unit_price: item.price, offline_replay: true },
    });
  }
  return { ok: "Food added." };
}

export async function closeSession(args: {
  sessionId: string;
  discountType?: "flat" | "percent" | null;
  discountValue?: number;
  discountReason?: string;
  paymentMode?: "cash" | "upi" | "card" | "due";
  amountPaidInput?: string;
}): Promise<{ ok?: string; error?: string }> {
  const ctx = await getSessionContext();
  if (!ctx) return { error: "Not signed in." };

  const session = await getSessionById(args.sessionId);
  if (!session) return { error: "Session not found." };
  if (session.status === "completed" || session.status === "cancelled") return { error: "Session is already closed." };

  const discountValue = Number(args.discountValue ?? 0);
  const hourlyRate = Number(session.hourly_rate_snapshot ?? 0);
  const startedAt = session.started_at;
  const elapsedSeconds = Math.max(0, Math.floor((Date.now() - new Date(startedAt).getTime()) / 1000));
  // subtract paused time roughly
  const pausedSeconds = Number(session.total_paused_seconds ?? 0);
  const effectiveElapsed = Math.max(0, elapsedSeconds - pausedSeconds);

  const closing = computeSessionBill({
    elapsedSeconds: effectiveElapsed,
    hourlyRate,
    extraControllers: Number(session.extra_controllers ?? 0),
    extraControllerRate: Number(session.extra_controller_rate_snapshot ?? 0),
    foodSubtotal: Number(session.food_subtotal ?? 0),
    discountType: discountValue > 0 ? (args.discountType ?? "flat") : null,
    discountValue,
  });

  const finalTotal = closing.netPayable;
  const paymentMode = args.paymentMode ?? "cash";
  const paidNow =
    paymentMode === "due"
      ? 0
      : (args.amountPaidInput ?? "").trim() === ""
        ? finalTotal
        : Math.max(0, Number(args.amountPaidInput) || 0);
  const splits = paidNow > 0 ? [{ mode: paymentMode, amount: paidNow }] : [];

  if (currentMode() === "demo") {
    const db = demoDb();
    const row = db.sessions.find((x) => x.id === args.sessionId);
    if (!row) return { error: "Session not found." };
    row.status = "completed";
    row.actual_end_at = NOW();
    row.paused_at = null;
    row.discount_type = discountValue > 0 ? (args.discountType ?? "flat") : null;
    row.discount_value = discountValue;
    row.discount_reason = (args.discountReason ?? "").trim() || null;
    row.gaming_subtotal = closing.gamingSubtotal;
    row.food_subtotal = closing.foodSubtotal;
    row.final_total = finalTotal;
    row.amount_paid = paidNow;
    row.payment_splits = splits as any;
    row.closed_by = ctx.profile.id;
    return { ok: "Session closed." };
  }

  const sb = supabase!;
  await sb.from("session_game_events").update({ ended_at: NOW() }).eq("session_id", args.sessionId).is("ended_at", null);

  const { error: closeError } = await sb
    .from("sessions")
    .update({
      status: "completed",
      actual_end_at: NOW(),
      paused_at: null,
      discount_type: discountValue > 0 ? (args.discountType ?? "flat") : null,
      discount_value: discountValue,
      discount_reason: (args.discountReason ?? "").trim() || null,
      gaming_subtotal: closing.gamingSubtotal,
      food_subtotal: closing.foodSubtotal,
      final_total: finalTotal,
      amount_paid: paidNow,
      payment_splits: splits,
      closed_by: ctx.profile.id,
    })
    .eq("id", args.sessionId);
  if (closeError) return { error: closeError.message };

  await sb.from("audit_logs").insert({
    actor_id: ctx.profile.id,
    action: discountValue > 0 ? "session.checkout_with_discount" : "session.checkout",
    entity_table: "sessions",
    entity_id: args.sessionId,
    old_value: { status: "active" },
    new_value: { status: "completed", offline_replay: true },
  });

  return { ok: "Session closed." };
}