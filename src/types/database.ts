/**
 * Domain types for the Gaming Cafe Admin & Operations system.
 *
 * These mirror `supabase/migrations/001_initial_schema.sql` one-to-one.
 * Timestamps are always ISO-8601 strings in UTC — the DB is the single
 * source of truth for time, the client only renders derived values.
 */

export type Role = "owner" | "sub_admin";

export type StationCategory = "driving_sim" | "ps5" | "rc_zone" | "other";
export type FloorZone = "left" | "center" | "right" | "front";
export type SessionStatus = "active" | "paused" | "completed" | "cancelled";
export type DiscountType = "flat" | "percent";
export type PaymentMode = "cash" | "upi" | "card" | "due";
export type BookingStatus =
  | "confirmed"
  | "checked_in"
  | "completed"
  | "cancelled"
  | "no_show";

export interface Profile {
  id: string;
  full_name: string;
  role: Role;
  max_discount_percent: number;
  can_apply_discount: boolean;
  is_active: boolean;
  created_at: string;
  /** Joined from auth.users / demo store, read-only. */
  email?: string | null;
}

export interface CafeSettings {
  id: number;
  cafe_name: string;
  maps_url: string;
  default_booking_reminder: string;
  currency_symbol: string;
  opening_cash_balance: number;
  opening_bank_balance: number;
  whatsapp_cloud_enabled: boolean;
  updated_at: string;
}

export interface Station {
  id: string;
  slot_number: number;
  name: string;
  category: StationCategory;
  floor_zone: FloorZone;
  grid_order: number;
  hourly_rate: number;
  multiplayer_rate: number;
  extra_controller_rate: number;
  is_active: boolean;
  created_at: string;
}

export interface Game {
  id: string;
  title: string;
  platform: string;
  special_rate: number | null;
  is_active: boolean;
}

export interface MenuItem {
  id: string;
  name: string;
  category: string;
  price: number;
  stock_qty: number | null;
  is_active: boolean;
}

export interface Customer {
  phone: string;
  name: string | null;
  notes: string | null;
  created_at: string;
}

export interface Session {
  id: string;
  station_id: string;
  customer_phone: string;
  customer_name?: string | null;
  started_at: string;
  expected_end_at: string | null;
  actual_end_at: string | null;
  paused_at: string | null;
  total_paused_seconds: number;
  status: SessionStatus;
  hourly_rate_snapshot: number;
  multiplayer_rate_snapshot: number;
  extra_controllers: number;
  extra_controller_rate_snapshot: number;
  player_count: number;
  game_rate_snapshot: number | null;
  game_ids: string[];
  discount_type: DiscountType;
  discount_value: number;
  discount_reason: string | null;
  gaming_subtotal: number;
  food_subtotal: number;
  final_total: number;
  amount_paid: number;
  notes: string | null;
  created_by: string | null;
  closed_by: string | null;
  group_id: string | null;
  payment_mode: PaymentMode | null;
  created_at: string;
}

export interface Booking {
  id: string;
  station_id: string;
  customer_phone: string;
  customer_name?: string | null;
  start_time: string;
  end_time: string;
  custom_reminder: string | null;
  notes: string | null;
  status: BookingStatus;
  whatsapp_sent: boolean;
  created_at: string;
}

export interface AuditLog {
  id: string;
  actor_id: string | null;
  actor_name?: string | null;
  action: string;
  entity_table: string;
  entity_id: string;
  old_value: unknown;
  new_value: unknown;
  created_at: string;
}

/** Everything the live floor needs, fetched in one server round-trip. */
export interface FloorSnapshot {
  settings: CafeSettings;
  stations: Station[];
  /** Sessions with status active | paused. */
  sessions: Session[];
  /** Confirmed bookings in the pre-book window. */
  bookings: Booking[];
  games: Game[];
  server_time: string;
}

export const STATION_CATEGORY_LABEL: Record<StationCategory, string> = {
  driving_sim: "Driving Sim",
  ps5: "PS5",
  rc_zone: "RC Zone",
  other: "Other",
};

export const FLOOR_ZONE_LABEL: Record<FloorZone, string> = {
  left: "Left",
  center: "Center",
  right: "Right",
  front: "Front",
};

export const FLOOR_ZONE_ORDER: FloorZone[] = ["left", "center", "right", "front"];
