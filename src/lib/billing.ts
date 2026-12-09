/**
 * Pure billing + timer math.
 *
 * IMPORTANT: nothing in this file trusts a client-side clock for billing.
 * Every value is derived from persisted server timestamps
 * (started_at / expected_end_at / paused_at / total_paused_seconds), so a
 * browser refresh, a second device, or a sleeping laptop cannot drift the
 * bill. `now` is only used to project "how many seconds have elapsed since
 * the server said the session started".
 */

import type {
  Booking,
  CafeSettings,
  Session,
  Station,
} from "@/types/database";

export const ENDING_SOON_SECONDS = 10 * 60;
export const PREBOOK_WINDOW_SECONDS = 30 * 60;

export type StationView = "empty" | "occupied" | "ending_soon" | "pre_booked";

export function parseTs(value: string | null | undefined): number | null {
  if (!value) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/** Seconds actually billed. Freezes while paused, excludes paused time. */
export function billableSeconds(session: Session, nowMs: number): number {
  const start = parseTs(session.started_at);
  if (start === null) return 0;
  const stop = session.status === "paused" ? parseTs(session.paused_at) ?? nowMs : nowMs;
  const raw = Math.floor((stop - start) / 1000) - (session.total_paused_seconds ?? 0);
  return Math.max(0, raw);
}

/** Seconds until expected end. `null` for open / postpaid sessions. */
export function remainingSeconds(session: Session, nowMs: number): number | null {
  const end = parseTs(session.expected_end_at);
  if (end === null) return null;
  const drift = elapsedWallSeconds(session, nowMs) - billableSeconds(session, nowMs);
  // Any paused wall-time pushes the projected end backwards by the same amount.
  return Math.max(0, Math.floor((end - nowMs + drift) / 1000));
}

function elapsedWallSeconds(session: Session, nowMs: number): number {
  const start = parseTs(session.started_at);
  if (start === null) return 0;
  return Math.max(0, Math.floor((nowMs - start) / 1000));
}

export interface ChargeBreakdown {
  hours: number;
  gaming: number;
  controllers: number;
  food: number;
  gross: number;
  discount: number;
  net: number;
}

/** Running / final money for a session at a given instant. */
export function computeCharges(session: Session, nowMs: number): ChargeBreakdown {
  const seconds =
    session.status === "completed" && session.actual_end_at
      ? billableSecondsAt(session, parseTs(session.actual_end_at) ?? nowMs)
      : billableSeconds(session, nowMs);
  const hours = seconds / 3600;

  const playerCount = Math.max(1, Number(session.player_count ?? 1) || 1);
  const specialRate = session.game_rate_snapshot;
  const baseRate =
    specialRate != null && Number(specialRate) > 0
      ? Number(specialRate)
      : playerCount > 1
        ? Number(session.multiplayer_rate_snapshot ?? session.hourly_rate_snapshot ?? 0)
        : Number(session.hourly_rate_snapshot ?? 0);
  // Multiplayer sessions charge the multiplayer rate per player.
  const gaming = round2(hours * baseRate * (playerCount > 1 ? playerCount : 1));
  const controllers = round2(
    Number(session.extra_controllers ?? 0) *
      Number(session.extra_controller_rate_snapshot ?? 0) *
      Math.max(hours, 0),
  );
  const food = round2(Number(session.food_subtotal ?? 0));
  const gross = round2(gaming + controllers + food);
  const discount = computeDiscount(gross, session.discount_type, session.discount_value);
  const net = round2(Math.max(0, gross - discount));

  return { hours, gaming, controllers, food, gross, discount, net };
}

function billableSecondsAt(session: Session, atMs: number): number {
  const start = parseTs(session.started_at);
  if (start === null) return 0;
  return Math.max(
    0,
    Math.floor((atMs - start) / 1000) - (session.total_paused_seconds ?? 0),
  );
}

export function computeDiscount(
  gross: number,
  type: "flat" | "percent",
  value: number,
): number {
  const v = Number(value) || 0;
  if (v <= 0) return 0;
  if (type === "percent") {
    const pct = Math.min(100, Math.max(0, v));
    return round2((gross * pct) / 100);
  }
  return round2(Math.min(gross, Math.max(0, v)));
}

/**
 * Discount gate for Sub-Admins. Owners are unlimited.
 * Returns the largest allowed discount amount for the operator.
 */
export function maxAllowedDiscount(
  gross: number,
  profile: { role: "owner" | "sub_admin"; max_discount_percent: number; can_apply_discount: boolean },
): number {
  if (profile.role === "owner") return gross;
  if (!profile.can_apply_discount) return 0;
  const cap = Math.min(100, Math.max(0, Number(profile.max_discount_percent) || 0));
  return round2((gross * cap) / 100);
}

export type DiscountCheck =
  | { ok: true; discount: number }
  | { ok: false; reason: string };

export function validateDiscount(args: {
  gross: number;
  type: "flat" | "percent";
  value: number;
  reason: string;
  profile: { role: "owner" | "sub_admin"; max_discount_percent: number; can_apply_discount: boolean };
}): DiscountCheck {
  const { gross, type, value, reason, profile } = args;
  if (value < 0) return { ok: false, reason: "Discount cannot be negative." };
  const discount = computeDiscount(gross, type, value);
  if (discount > 0 && reason.trim().length < 3) {
    return { ok: false, reason: "A reason note is required for any discount." };
  }
  const cap = maxAllowedDiscount(gross, profile);
  if (discount > cap + 0.001) {
    return {
      ok: false,
      reason:
        profile.role === "sub_admin"
          ? `Exceeds your ${profile.max_discount_percent}% discount cap (₹${round2(cap).toFixed(2)}).`
          : "Discount exceeds the bill total.",
    };
  }
  return { ok: true, discount };
}

/** Next confirmed/checked-in booking for a station, if inside the window. */
export function upcomingBooking(
  bookings: Booking[],
  stationId: string,
  nowMs: number,
): Booking | null {
  const candidates = bookings
    .filter(
      (b) =>
        b.station_id === stationId &&
        (b.status === "confirmed" || b.status === "checked_in"),
    )
    .map((b) => ({ b, start: parseTs(b.start_time) }))
    .filter((x): x is { b: Booking; start: number } => x.start !== null)
    .filter((x) => {
      const end = parseTs(x.b.end_time) ?? x.start;
      return x.start - nowMs <= PREBOOK_WINDOW_SECONDS * 1000 && end >= nowMs;
    })
    .sort((a, b) => a.start - b.start);
  return candidates[0]?.b ?? null;
}

export interface StationLiveState {
  view: StationView;
  session: Session | null;
  booking: Booking | null;
  billableSeconds: number;
  remainingSeconds: number | null;
  charges: ChargeBreakdown | null;
}

export function stationLiveState(
  station: Station,
  sessions: Session[],
  bookings: Booking[],
  nowMs: number,
): StationLiveState {
  const session = sessions.find((s) => s.station_id === station.id) ?? null;
  const booking = upcomingBooking(bookings, station.id, nowMs);

  if (session) {
    const remaining = remainingSeconds(session, nowMs);
    const view: StationView =
      remaining !== null && remaining <= ENDING_SOON_SECONDS ? "ending_soon" : "occupied";
    return {
      view,
      session,
      booking,
      billableSeconds: billableSeconds(session, nowMs),
      remainingSeconds: remaining,
      charges: computeCharges(session, nowMs),
    };
  }

  return {
    view: booking ? "pre_booked" : "empty",
    session: null,
    booking,
    billableSeconds: 0,
    remainingSeconds: null,
    charges: null,
  };
}

/* ---------------------------------- format --------------------------------- */

export function formatDuration(totalSeconds: number, opts?: { compact?: boolean }): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (opts?.compact) {
    return h > 0 ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m ${String(sec).padStart(2, "0")}s`;
  }
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

export function formatClock(ms: number | string | null | undefined): string {
  const t = typeof ms === "string" ? parseTs(ms) : ms;
  if (t === null || t === undefined || !Number.isFinite(t)) return "--:--";
  return new Date(t).toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

export function formatDate(ms: number | string | null | undefined): string {
  const t = typeof ms === "string" ? parseTs(ms) : ms;
  if (t === null || t === undefined || !Number.isFinite(t)) return "--";
  return new Date(t).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function formatMoney(value: number, symbol = "₹"): string {
  const n = Number(value) || 0;
  const body = n.toLocaleString("en-IN", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
  return `${symbol}${body}`;
}

export function settingsSymbol(settings?: Pick<CafeSettings, "currency_symbol"> | null) {
  return settings?.currency_symbol?.trim() || "₹";
}
