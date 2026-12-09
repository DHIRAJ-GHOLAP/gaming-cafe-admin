import type {
  CafeSettings,
  Customer,
  Session,
  Station,
  Game,
  MenuItem,
} from "../types/database";
import { demoDb, demoId } from "./demo/store";
import { currentProfile } from "./auth";
import { computeCharges } from "./billing";
import type { ChargeBreakdown } from "./billing";

// Local type extension for food orders (not in shared database.ts)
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

export function isDemoMode() {
  return true;
}

export function getSettings(): CafeSettings {
  return demoDb().settings;
}

export function listStations() {
  return demoDb()
    .stations.filter((s) => s.is_active)
    .slice()
    .sort((a, b) => a.grid_order - b.grid_order || a.slot_number - b.slot_number);
}

export function listGames() {
  return demoDb()
    .games.filter((g) => g.is_active)
    .slice()
    .sort((a, b) => a.title.localeCompare(b.title));
}

export function listMenuItems() {
  return demoDb()
    .menu.filter((m) => m.is_active)
    .slice()
    .sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
}

export function listSessions(status?: Session["status"] | Session["status"][]) {
  const db = demoDb();
  const wanted = Array.isArray(status) ? status : status ? [status] : null;
  return db.sessions
    .filter((s) => (wanted ? wanted.includes(s.status) : true))
    .slice()
    .sort((a, b) => b.started_at.localeCompare(a.started_at));
}

export function getSessionById(id: string) {
  return demoDb().sessions.find((s) => s.id === id) ?? null;
}

export function listCustomers() {
  return demoDb().customers.slice().sort((a, b) => a.phone.localeCompare(b.phone));
}

export function listSessionsByPhone(phone: string) {
  return demoDb()
    .sessions.filter((s) => s.customer_phone === phone)
    .sort((a, b) => b.started_at.localeCompare(a.started_at));
}

export function listFoodOrders(sessionId: string): FoodOrderRow[] {
  return (demoDb() as any).foodOrders
    .filter((o: any) => o.session_id === sessionId)
    .slice()
    .sort((a: any, b: any) => a.created_at.localeCompare(b.created_at));
}

const NOW = () => new Date().toISOString();

export function startSession(args: {
  stationId: string;
  phone: string;
  name?: string;
  extraControllers?: number;
  expectedMinutes?: number | null;
  gameIds?: string[];
  notes?: string;
}): { ok?: string; error?: string } {
  const db = demoDb();
  const station = db.stations.find((s) => s.id === args.stationId);
  if (!station) return { error: "Station not found." };
  const live = db.sessions.find(
    (s) => s.station_id === args.stationId && (s.status === "active" || s.status === "paused"),
  );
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
    created_by: currentProfile().id,
    closed_by: null,
    group_id: null,
    payment_mode: null,
    created_at: NOW(),
  });

  return { ok: "Session started." };
}

export function addFood(args: { sessionId: string; menuItemId: string; qty: number }) {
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
  if (item.stock_qty !== null) {
    item.stock_qty = Math.max(0, item.stock_qty - args.qty);
  }
  return { ok: "Food added." };
}

export function closeSession(args: {
  sessionId: string;
  discountType?: "flat" | "percent";
  discountValue?: number;
  discountReason?: string;
  paymentMode?: Session["payment_mode"];
  groupWith?: string[];
}): { ok?: string; error?: string } {
  const db = demoDb();
  const session = db.sessions.find((s) => s.id === args.sessionId);
  if (!session) return { error: "Session not found." };
  if (session.status === "completed" || session.status === "cancelled") {
    return { error: "Session is already closed." };
  }

  const discountType = args.discountType ?? "flat";
  const discountValue = args.discountValue ?? 0;
  const discountReason = args.discountReason ?? "";
  const paymentMode = args.paymentMode ?? "cash";
  const groupWith = args.groupWith ?? [];

  const groupId = groupWith.length ? session.group_id ?? `grp-${Date.now()}` : session.group_id;

  const all = listSessions();
  const selected = all.filter((s) => groupWith.includes(s.id));
  const groupMembers: Session[] = groupWith.length ? [session, ...selected] : [];

  const closeSingle = (target: Session, isPayer: boolean, now: string, groupTotal?: number) => {
    const charges = computeCharges(
      { ...target, actual_end_at: now, discount_type: discountType, discount_value: discountValue },
      Date.parse(now),
    );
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
    row.closed_by = currentProfile().id;
    row.group_id = groupId;
  };

  if (groupMembers.length) {
    const now = NOW();
    const groupTotal = groupMembers.reduce((sum, s) => {
      const c = computeCharges(
        { ...s, actual_end_at: now, discount_type: discountType, discount_value: discountValue },
        Date.parse(now),
      );
      return sum + c.net;
    }, 0);
    for (const s of groupMembers) {
      const isPayer = s.id === args.sessionId;
      closeSingle(s, isPayer, now, isPayer ? groupTotal : undefined);
    }
    return { ok: `Group of ${groupMembers.length} sessions closed.` };
  }

  closeSingle(session, true, NOW());
  return { ok: "Session closed." };
}

export { ChargeBreakdown };