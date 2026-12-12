export type StaffRole =
  | 'owner'
  | 'admin'
  | 'sub_admin'
  | 'manager'
  | 'staff'
  | 'kitchen';

export type FoodOrderStatus = 'pending' | 'ready' | 'delivered';

export type StationCategory = 'driving_sim' | 'ps5' | 'rc_zone' | 'other';
export type FloorZone = 'left' | 'center' | 'right' | 'front';
export type SessionStatus = 'active' | 'paused' | 'completed' | 'cancelled';
export type DiscountType = 'flat' | 'percent';
export type BookingStatus = 'confirmed' | 'checked_in' | 'completed' | 'cancelled' | 'no_show';
export type ExpensePaymentMode = 'cash' | 'upi_bank';
export type BalanceSheetEntryType = 'asset' | 'liability' | 'equity';

export interface PaymentSplit {
  mode: 'cash' | 'upi' | 'card' | 'due';
  amount: number;
}

export interface Profile {
  id: string;
  full_name: string;
  username: string | null;
  role: StaffRole;
  max_discount_percent: number;
  can_apply_discount: boolean;
  is_active: boolean;
  created_at: string;
}

export interface CafeSettings {
  id: number;
  cafe_name: string;
  maps_url: string | null;
  default_booking_reminder: string;
  currency_symbol: string;
  opening_cash_balance: number;
  opening_bank_balance: number;
  whatsapp_cloud_enabled: boolean;
  gst_number: string | null;
  gst_rate: number;
  // Happy hour configuration (owner/admin-tweakable).
  happy_hour_enabled?: boolean;
  happy_hour_start?: string | null;
  happy_hour_end?: string | null;
  happy_hour_discount_percent?: number;
  // Pricing configuration (admin-tweakable hourly rates)
  single_player_hourly_rate?: number;
  multiplayer_hourly_rate?: number;
  extra_controller_hourly_rate?: number;
  special_game_hourly_rate?: number;
  simulator_hourly_rate?: number;
  updated_at: string;
}

export interface WhatsAppCredentials {
  id: number;
  phone_number_id: string | null;
  access_token: string | null;
  business_account_id: string | null;
  verify_token: string | null;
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
  extra_controller_rate: number;
  is_active: boolean;
  is_maintenance: boolean;
  created_at: string;
}

export interface GameCatalogItem {
  id: string;
  title: string;
  platform: string;
  hourly_rate: number;
  is_active: boolean;
}

export interface MenuItem {
  id: string;
  name: string;
  category: string;
  price: number;
  stock_qty: number | null;
  low_stock_threshold: number | null;
  is_active: boolean;
}

export interface Customer {
  phone: string;
  name: string | null;
  notes: string | null;
  public_token: string;
  loyalty_points: number;
  free_minutes: number;
  loyalty_tier: string;
  created_at: string;
}

export interface Session {
  id: string;
  station_id: string;
  customer_phone: string;
  started_at: string;
  expected_end_at: string | null;
  actual_end_at: string | null;
  paused_at: string | null;
  total_paused_seconds: number;
  grace_hour_used: boolean;
  status: SessionStatus;
  hourly_rate_snapshot: number;
  extra_controllers: number;
  extra_controller_rate_snapshot: number;
  game_ids: string[];
  discount_type: DiscountType | null;
  discount_value: number;
  discount_reason: string | null;
  gaming_subtotal: number;
  food_subtotal: number;
  final_total: number;
  amount_paid: number;
  payment_splits: PaymentSplit[];
  notes: string | null;
  created_by: string | null;
  closed_by: string | null;
  refund_amount: number;
  refund_reason: string | null;
  refunded_at: string | null;
  refunded_by: string | null;
  // Advance collected on the linked booking (migration 019).
  advance_amount?: number;
  advance_mode?: string | null;
  booking_id?: string | null;
  created_at: string;
}

export interface SessionFoodOrder {
  id: string;
  session_id: string;
  menu_item_id: string | null;
  item_name_snapshot: string;
  qty: number;
  unit_price_snapshot: number;
  line_total: number;
  // Kitchen flow (migration 013). Older rows read as 'pending'.
  status?: FoodOrderStatus;
  ready_at?: string | null;
  ready_by?: string | null;
  delivered_at?: string | null;
  delivered_by?: string | null;
  created_at: string;
}

export interface SessionControllerEvent {
  id: string;
  session_id: string;
  started_at: string;
  ended_at: string | null;
  created_by: string | null;
  created_at: string;
}

export interface SessionGameEvent {
  id: string;
  session_id: string;
  game_id: string | null;
  title_snapshot: string | null;
  started_at: string;
  ended_at: string | null;
  created_by: string | null;
  created_at: string;
}

export interface Booking {
  id: string;
  station_id: string;
  customer_phone: string;
  start_time: string;
  end_time: string;
  custom_reminder: string | null;
  notes: string | null;
  status: BookingStatus;
  whatsapp_sent: boolean;
  // Advance collected at booking time (migration 019).
  advance_amount?: number;
  advance_mode?: string | null;
  advance_paid_at?: string | null;
  session_id?: string | null;
  created_by: string | null;
  created_at: string;
}

export interface Expense {
  id: string;
  expense_date: string;
  category: string;
  description: string;
  amount: number;
  payment_mode: ExpensePaymentMode;
  created_by: string | null;
  created_at: string;
}

export interface BalanceSheetItem {
  id: string;
  entry_type: BalanceSheetEntryType;
  label: string;
  amount: number;
  updated_at: string;
}

export interface Announcement {
  id: string;
  title: string;
  message_body: string;
  audience_filter: string;
  recipient_count: number;
  sent_at: string;
  created_by: string | null;
}

export interface AuditLog {
  id: string;
  actor_id: string | null;
  action: string;
  entity_table: string;
  entity_id: string;
  old_value: Record<string, unknown> | null;
  new_value: Record<string, unknown> | null;
  created_at: string;
}

export type FloorStationVisualStatus =
  | 'EMPTY'
  | 'OCCUPIED'
  | 'ENDING_SOON'
  | 'PRE_BOOKED'
  | 'PAUSED'
  | 'MAINTENANCE';