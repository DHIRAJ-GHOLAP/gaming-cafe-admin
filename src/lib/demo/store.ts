import "server-only";

import type {
  AuditLog,
  Booking,
  CafeSettings,
  Customer,
  Game,
  MenuItem,
  Profile,
  Session,
  Station,
} from "@/types/database";

/**
 * Local demo store.
 *
 * Only used when Supabase environment variables are absent, so the Phase 1
 * UI can be reviewed before the project is connected. It holds the exact same
 * shapes as the SQL schema and lives in process memory — it is NOT a
 * persistence layer and never replaces Supabase in production.
 */

interface DemoFoodOrder {
  id: string;
  session_id: string;
  menu_item_id: string | null;
  item_name_snapshot: string;
  qty: number;
  unit_price_snapshot: number;
  line_total: number;
  created_at: string;
}

interface DemoData {
  profiles: Profile[];
  settings: CafeSettings;
  stations: Station[];
  games: Game[];
  menu: MenuItem[];
  customers: Customer[];
  sessions: Session[];
  bookings: Booking[];
  foodOrders: DemoFoodOrder[];
  auditLogs: AuditLog[];
}

const globalRef = globalThis as unknown as { __gcDemoDb?: DemoData };

const iso = (offsetMinutes: number) => new Date(Date.now() + offsetMinutes * 60_000).toISOString();
const uid = (prefix: string) =>
  `${prefix}-${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-3)}`;

function seed(): DemoData {
  const now = Date.now();
  const stationIds = {
    sim1: "st-sim-1",
    sim2: "st-sim-2",
    ps5a: "st-ps5-1",
    ps5b: "st-ps5-2",
    rc: "st-rc-1",
  };

  const stations: Station[] = [
    {
      id: stationIds.sim1,
      slot_number: 1,
      name: "Driving Simulator 1",
      category: "driving_sim",
      floor_zone: "right",
      grid_order: 1,
      hourly_rate: 300,
      multiplayer_rate: 450,
      extra_controller_rate: 0,
      is_active: true,
      created_at: iso(-60 * 24 * 90),
    },
    {
      id: stationIds.sim2,
      slot_number: 2,
      name: "Driving Simulator 2",
      category: "driving_sim",
      floor_zone: "right",
      grid_order: 2,
      hourly_rate: 300,
      multiplayer_rate: 450,
      extra_controller_rate: 0,
      is_active: true,
      created_at: iso(-60 * 24 * 90),
    },
    {
      id: stationIds.ps5a,
      slot_number: 3,
      name: "PS5 Station 1",
      category: "ps5",
      floor_zone: "left",
      grid_order: 3,
      hourly_rate: 200,
      multiplayer_rate: 300,
      extra_controller_rate: 50,
      is_active: true,
      created_at: iso(-60 * 24 * 90),
    },
    {
      id: stationIds.ps5b,
      slot_number: 4,
      name: "PS5 Station 2",
      category: "ps5",
      floor_zone: "center",
      grid_order: 4,
      hourly_rate: 200,
      multiplayer_rate: 300,
      extra_controller_rate: 50,
      is_active: true,
      created_at: iso(-60 * 24 * 90),
    },
    {
      id: stationIds.rc,
      slot_number: 5,
      name: "RC Toy Arena",
      category: "rc_zone",
      floor_zone: "front",
      grid_order: 5,
      hourly_rate: 250,
      multiplayer_rate: 375,
      extra_controller_rate: 0,
      is_active: true,
      created_at: iso(-60 * 24 * 90),
    },
  ];

  const games: Game[] = [
    { id: "gm-fc25", title: "EA Sports FC 25", platform: "PS5", special_rate: null, is_active: true },
    { id: "gm-gt7", title: "Gran Turismo 7", platform: "PS5", special_rate: null, is_active: true },
    { id: "gm-tekken", title: "Tekken 8", platform: "PS5", special_rate: null, is_active: true },
    { id: "gm-spidey", title: "Spider-Man 2", platform: "PS5", special_rate: null, is_active: true },
    { id: "gm-mk1", title: "Mortal Kombat 1", platform: "PS5", special_rate: null, is_active: true },
    { id: "gm-assetto", title: "Assetto Corsa", platform: "PC/Sim", special_rate: null, is_active: true },
    { id: "gm-rc", title: "RC Drift Arena", platform: "RC/Party", special_rate: null, is_active: true },
    { id: "gm-gta6", title: "GTA 6", platform: "PS5", special_rate: 149, is_active: true },
    { id: "gm-gow", title: "God of War", platform: "PS5", special_rate: 199, is_active: true },
  ];

  const menu: MenuItem[] = [
    { id: "mi-coffee", name: "Cold Coffee", category: "Beverages", price: 120, stock_qty: 24, is_active: true },
    { id: "mi-coke", name: "Coke (300ml)", category: "Beverages", price: 60, stock_qty: 40, is_active: true },
    { id: "mi-pepsi", name: "Pepsi (300ml)", category: "Beverages", price: 60, stock_qty: 36, is_active: true },
    { id: "mi-energy", name: "Energy Drink", category: "Beverages", price: 130, stock_qty: 18, is_active: true },
    { id: "mi-maggi", name: "Masala Maggi", category: "Snacks", price: 90, stock_qty: null, is_active: true },
    { id: "mi-fries", name: "Peri Peri Fries", category: "Snacks", price: 140, stock_qty: null, is_active: true },
    { id: "mi-sandwich", name: "Veg Sandwich", category: "Snacks", price: 110, stock_qty: null, is_active: true },
    { id: "mi-water", name: "Mineral Water", category: "Beverages", price: 20, stock_qty: 60, is_active: true },
  ];

  const customers: Customer[] = [
    { phone: "9876543210", name: "Arjun Mehta", notes: null, created_at: iso(-60 * 24 * 40) },
    { phone: "9822011456", name: "Sana Khan", notes: "Prefers wheel setup", created_at: iso(-60 * 24 * 22) },
    { phone: "9711230098", name: null, notes: null, created_at: iso(-60 * 24 * 9) },
  ];

  const sessions: Session[] = [
    {
      id: "ss-ps5-1",
      station_id: stationIds.ps5a,
      customer_phone: "9876543210",
      customer_name: "Arjun Mehta",
      started_at: iso(-55),
      expected_end_at: iso(5),
      actual_end_at: null,
      paused_at: null,
      total_paused_seconds: 0,
      status: "active",
      hourly_rate_snapshot: 200,
      multiplayer_rate_snapshot: 300,
      extra_controllers: 1,
      extra_controller_rate_snapshot: 50,
      player_count: 2,
      game_rate_snapshot: null,
      game_ids: ["gm-fc25", "gm-tekken"],
      discount_type: "flat",
      discount_value: 0,
      discount_reason: null,
      gaming_subtotal: 0,
      food_subtotal: 240,
      final_total: 0,
      amount_paid: 0,
      notes: null,
      created_by: "demo-sub",
      closed_by: null,
      group_id: null,
      payment_mode: null,
      created_at: iso(-55),
    },
    {
      id: "ss-sim-1",
      station_id: stationIds.sim1,
      customer_phone: "9822011456",
      customer_name: "Sana Khan",
      started_at: iso(-25),
      expected_end_at: null,
      actual_end_at: null,
      paused_at: null,
      total_paused_seconds: 0,
      status: "active",
      hourly_rate_snapshot: 300,
      multiplayer_rate_snapshot: 450,
      extra_controllers: 0,
      extra_controller_rate_snapshot: 0,
      player_count: 1,
      game_rate_snapshot: null,
      game_ids: ["gm-assetto"],
      discount_type: "flat",
      discount_value: 0,
      discount_reason: null,
      gaming_subtotal: 0,
      food_subtotal: 0,
      final_total: 0,
      amount_paid: 0,
      notes: "Open / postpaid walk-in",
      created_by: "demo-sub",
      closed_by: null,
      group_id: null,
      payment_mode: null,
      created_at: iso(-25),
    },
    {
      id: "ss-rc-1",
      station_id: stationIds.rc,
      customer_phone: "9711230098",
      customer_name: null,
      started_at: iso(-40),
      expected_end_at: iso(50),
      actual_end_at: null,
      paused_at: iso(-6),
      total_paused_seconds: 180,
      status: "paused",
      hourly_rate_snapshot: 250,
      multiplayer_rate_snapshot: 375,
      extra_controllers: 0,
      extra_controller_rate_snapshot: 0,
      player_count: 1,
      game_rate_snapshot: null,
      game_ids: ["gm-rc"],
      discount_type: "flat",
      discount_value: 0,
      discount_reason: null,
      gaming_subtotal: 0,
      food_subtotal: 60,
      final_total: 0,
      amount_paid: 0,
      notes: null,
      created_by: "demo-sub",
      closed_by: null,
      group_id: null,
      payment_mode: null,
      created_at: iso(-40),
    },
  ];

  const foodOrders: DemoFoodOrder[] = [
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
    {
      id: "fo-rc-1a",
      session_id: "ss-rc-1",
      menu_item_id: "mi-coke",
      item_name_snapshot: "Coke (300ml)",
      qty: 1,
      unit_price_snapshot: 60,
      line_total: 60,
      created_at: iso(-38),
    },
  ];

  const bookings: Booking[] = [
    {
      id: "bk-ps5-2",
      station_id: stationIds.ps5b,
      customer_phone: "9876543210",
      customer_name: "Arjun Mehta",
      start_time: iso(18),
      end_time: iso(78),
      custom_reminder: null,
      notes: "2 controllers",
      status: "confirmed",
      whatsapp_sent: false,
      created_at: iso(-180),
    },
  ];

  // Keep timestamps coherent for the demo (now is captured once above).
  void now;

  return {
    profiles: [
      {
        id: "demo-owner",
        full_name: "Owner",
        role: "owner",
        max_discount_percent: 100,
        can_apply_discount: true,
        is_active: true,
        created_at: iso(-60 * 24 * 120),
        email: "owner@cafe.local",
      },
      {
        id: "demo-sub",
        full_name: "Counter Staff",
        role: "sub_admin",
        max_discount_percent: 10,
        can_apply_discount: true,
        is_active: true,
        created_at: iso(-60 * 24 * 30),
        email: "staff@cafe.local",
      },
    ],
    settings: {
      id: 1,
      cafe_name: "Level Up Gaming Cafe",
      maps_url: "https://maps.google.com/?q=Level+Up+Gaming+Cafe",
      default_booking_reminder:
        "Please bring your own headphones and arrive 5 mins early.",
      currency_symbol: "₹",
      opening_cash_balance: 5000,
      opening_bank_balance: 25000,
      whatsapp_cloud_enabled: false,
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
