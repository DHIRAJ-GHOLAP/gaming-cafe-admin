import type {
  AuditLog,
  Booking,
  CafeSettings,
  Customer,
  GameCatalogItem,
  MenuItem,
  Profile,
  Session,
  SessionFoodOrder,
  Station,
} from "../../types/database";

interface DemoData {
  profiles: Profile[];
  settings: CafeSettings;
  stations: Station[];
  games: GameCatalogItem[];
  menu: MenuItem[];
  customers: Customer[];
  sessions: Session[];
  bookings: Booking[];
  foodOrders: SessionFoodOrder[];
  auditLogs: AuditLog[];
}

const globalRef = globalThis as unknown as { __gcDemoDb?: DemoData };

const iso = (offsetMinutes: number) => new Date(Date.now() + offsetMinutes * 60_000).toISOString();
const uid = (prefix: string) => `${prefix}-${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-3)}`;

function seed(): DemoData {
  const stationIds = {
    sim1: "st-sim-1",
    sim2: "st-sim-2",
    ps5a: "st-ps5-1",
    ps5b: "st-ps5-2",
    ps5c: "st-ps5-3",
    rc: "st-rc-1",
  };

  const stations: Station[] = [
    { id: stationIds.sim1, slot_number: 1, name: "Simulator 1", category: "driving_sim", floor_zone: "right", grid_order: 3, hourly_rate: 199, extra_controller_rate: 0, is_active: true, is_maintenance: false, created_at: iso(-60 * 24 * 90) },
    { id: stationIds.sim2, slot_number: 2, name: "Simulator 2", category: "driving_sim", floor_zone: "right", grid_order: 4, hourly_rate: 199, extra_controller_rate: 0, is_active: true, is_maintenance: false, created_at: iso(-60 * 24 * 90) },
    { id: stationIds.ps5a, slot_number: 3, name: "PS5 · Right 1", category: "ps5", floor_zone: "right", grid_order: 1, hourly_rate: 99, extra_controller_rate: 90, is_active: true, is_maintenance: false, created_at: iso(-60 * 24 * 90) },
    { id: stationIds.ps5b, slot_number: 4, name: "PS5 · Right 2", category: "ps5", floor_zone: "right", grid_order: 2, hourly_rate: 99, extra_controller_rate: 90, is_active: true, is_maintenance: false, created_at: iso(-60 * 24 * 90) },
    { id: stationIds.ps5c, slot_number: 5, name: "PS5 · Left", category: "ps5", floor_zone: "left", grid_order: 1, hourly_rate: 99, extra_controller_rate: 90, is_active: true, is_maintenance: false, created_at: iso(-60 * 24 * 90) },
    { id: stationIds.rc, slot_number: 6, name: "RC Play Area", category: "rc_zone", floor_zone: "left", grid_order: 2, hourly_rate: 99, extra_controller_rate: 0, is_active: true, is_maintenance: false, created_at: iso(-60 * 24 * 90) },
  ];

  const games: GameCatalogItem[] = [
    { id: "gm-gta6", title: "GTA 6", platform: "PS5", hourly_rate: 149, is_active: true },
    { id: "gm-gow", title: "God of War", platform: "PS5", hourly_rate: 199, is_active: true },
    { id: "gm-fc25", title: "EA Sports FC 25", platform: "PS5", hourly_rate: 99, is_active: true },
    { id: "gm-assetto", title: "Assetto Corsa", platform: "PC/Sim", hourly_rate: 99, is_active: true },
  ];

  const menu: MenuItem[] = [
    { id: "mi-coffee", name: "Cold Coffee", category: "Beverages", price: 120, stock_qty: 24, low_stock_threshold: 5, is_active: true },
    { id: "mi-coke", name: "Coke (300ml)", category: "Beverages", price: 60, stock_qty: 40, low_stock_threshold: 10, is_active: true },
    { id: "mi-maggi", name: "Masala Maggi", category: "Snacks", price: 90, stock_qty: null, low_stock_threshold: null, is_active: true },
  ];

  const customers: Customer[] = [
    { phone: "9876543210", name: "Arjun Mehta", notes: null, created_at: iso(-60 * 24 * 40) },
    { phone: "9822011456", name: "Sana Khan", notes: "Prefers wheel setup", created_at: iso(-60 * 24 * 22) },
  ];

  const sessions: Session[] = [
    {
      id: "ss-ps5-1",
      station_id: stationIds.ps5a,
      customer_phone: "9876543210",
      started_at: iso(-55),
      expected_end_at: iso(5),
      actual_end_at: null,
      paused_at: null,
      total_paused_seconds: 0,
      grace_hour_used: false,
      status: "active",
      hourly_rate_snapshot: 99,
      extra_controllers: 1,
      extra_controller_rate_snapshot: 90,
      game_ids: ["gm-fc25"],
      discount_type: null,
      discount_value: 0,
      discount_reason: null,
      gaming_subtotal: 0,
      food_subtotal: 240,
      final_total: 0,
      amount_paid: 0,
      payment_splits: [],
      notes: null,
      created_by: "demo-sub",
      closed_by: null,
      refund_amount: 0,
      refund_reason: null,
      refunded_at: null,
      refunded_by: null,
      created_at: iso(-55),
    },
    {
      id: "ss-sim-1",
      station_id: stationIds.sim1,
      customer_phone: "9822011456",
      started_at: iso(-25),
      expected_end_at: null,
      actual_end_at: null,
      paused_at: null,
      total_paused_seconds: 0,
      grace_hour_used: false,
      status: "active",
      hourly_rate_snapshot: 199,
      extra_controllers: 0,
      extra_controller_rate_snapshot: 0,
      game_ids: ["gm-assetto"],
      discount_type: null,
      discount_value: 0,
      discount_reason: null,
      gaming_subtotal: 0,
      food_subtotal: 0,
      final_total: 0,
      amount_paid: 0,
      payment_splits: [],
      notes: "Open / postpaid walk-in",
      created_by: "demo-sub",
      closed_by: null,
      refund_amount: 0,
      refund_reason: null,
      refunded_at: null,
      refunded_by: null,
      created_at: iso(-25),
    },
  ];

  const foodOrders: SessionFoodOrder[] = [
    {
      id: "fo-ps5-1a",
      session_id: "ss-ps5-1",
      menu_item_id: "mi-coffee",
      item_name_snapshot: "Cold Coffee",
      qty: 2,
      unit_price_snapshot: 120,
      line_total: 240,
      created_at: iso(-50),
    },
  ];

  const bookings: Booking[] = [];

  return {
    profiles: [
      { id: "demo-owner", full_name: "Owner", role: "owner", max_discount_percent: 100, can_apply_discount: true, is_active: true, created_at: iso(-60 * 24 * 120) },
      { id: "demo-sub", full_name: "Counter Staff", role: "sub_admin", max_discount_percent: 10, can_apply_discount: true, is_active: true, created_at: iso(-60 * 24 * 30) },
    ],
    settings: {
      id: 1,
      cafe_name: "Multiverse",
      maps_url: null,
      default_booking_reminder: "Please bring your own headphones and arrive 5 mins early.",
      currency_symbol: "₹",
      opening_cash_balance: 5000,
      opening_bank_balance: 25000,
      whatsapp_cloud_enabled: false,
      gst_number: null,
      gst_rate: 0,
      updated_at: iso(-120),
    },
    stations,
    games,
    menu,
    customers,
    sessions,
    bookings,
    foodOrders,
    auditLogs: [],
  };
}

export function demoDb(): DemoData {
  if (!globalRef.__gcDemoDb) globalRef.__gcDemoDb = seed();
  return globalRef.__gcDemoDb;
}

export function resetDemoDb() {
  globalRef.__gcDemoDb = seed();
}

export function demoId(prefix: string) {
  return uid(prefix);
}