import type {
  Booking,
  DiscountType,
  FloorStationVisualStatus,
  Session,
  Station,
} from "../types/database";

export interface SessionTimerSnapshot {
  elapsedSeconds: number;
  remainingSeconds: number | null;
  isOvertime: boolean;
  isEndingSoon: boolean;
  isPaused: boolean;
}

export function computeSessionTimer(
  session: Pick<Session, "started_at" | "expected_end_at" | "paused_at" | "total_paused_seconds" | "status" | "actual_end_at">,
  nowMs: number = Date.now(),
): SessionTimerSnapshot {
  const startMs = new Date(session.started_at).getTime();
  const totalPausedSec = Math.max(0, Number(session.total_paused_seconds) || 0);
  const isPaused = session.status === "paused" && Boolean(session.paused_at);

  const effectiveEndRefMs = session.actual_end_at
    ? new Date(session.actual_end_at).getTime()
    : isPaused && session.paused_at
      ? new Date(session.paused_at).getTime()
      : nowMs;

  const rawElapsedSec = Math.floor((effectiveEndRefMs - startMs) / 1000);
  const elapsedSeconds = Math.max(0, rawElapsedSec - totalPausedSec);

  if (!session.expected_end_at) {
    return { elapsedSeconds, remainingSeconds: null, isOvertime: false, isEndingSoon: false, isPaused };
  }

  const expectedEndMs = new Date(session.expected_end_at).getTime();
  const diffSec = Math.floor((expectedEndMs - effectiveEndRefMs) / 1000);
  const isOvertime = diffSec < 0;
  const remainingSeconds = Math.max(0, diffSec);
  const isEndingSoon = !isPaused && diffSec <= 10 * 60;

  return { elapsedSeconds, remainingSeconds, isOvertime, isEndingSoon, isPaused };
}

export interface LiveBillBreakdown {
  gamingCharge: number;
  controllerCharge: number;
  gamingSubtotal: number;
  foodSubtotal: number;
  grossTotal: number;
  discountAmount: number;
  netPayable: number;
}

export function computeSessionBill(params: {
  elapsedSeconds: number;
  hourlyRate: number;
  extraControllers: number;
  extraControllerRate: number;
  foodSubtotal: number;
  discountType?: DiscountType | null;
  discountValue?: number;
}): LiveBillBreakdown {
  const hours = Math.max(0, params.elapsedSeconds) / 3600;
  const gamingCharge = Math.round(hours * Math.max(0, params.hourlyRate));
  const controllerCharge = Math.round(
    hours * Math.max(0, params.extraControllers) * Math.max(0, params.extraControllerRate),
  );
  const gamingSubtotal = gamingCharge + controllerCharge;
  const foodSubtotal = Math.max(0, Math.round(params.foodSubtotal));
  const grossTotal = gamingSubtotal + foodSubtotal;

  const rawDiscountVal = Math.max(0, Number(params.discountValue) || 0);
  let discountAmount = 0;
  if (params.discountType === "percent") {
    discountAmount = Math.round((grossTotal * Math.min(100, rawDiscountVal)) / 100);
  } else {
    discountAmount = Math.round(Math.min(grossTotal, rawDiscountVal));
  }

  const netPayable = Math.max(0, grossTotal - discountAmount);

  return { gamingCharge, controllerCharge, gamingSubtotal, foodSubtotal, grossTotal, discountAmount, netPayable };
}

export function resolveEffectiveHourlyRate(stationRate: number, titleRates: number[] = []): number {
  const gameRates = titleRates.map((r) => Math.max(0, Number(r) || 0)).filter((r) => r > 0);
  // Game special rates win over the station rate (PS5 price conflict fix).
  if (gameRates.length > 0) return Math.max(...gameRates);
  return Math.max(0, Number(stationRate) || 0);
}

export function multiplayerSessionHourlyCost(stationMultiplayerRate: number, playerCount: number): number {
  const rate = Math.max(0, Number(stationMultiplayerRate) || 0);
  const players = Math.max(1, Number(playerCount) || 1);
  // Multiplayer extension charges the multiplayer rate per player.
  return rate * players;
}

export function resolveStationVisualStatus(
  activeSession: Session | undefined,
  upcomingBooking: Booking | undefined,
  nowMs: number = Date.now(),
  isMaintenance: boolean = false,
): { status: FloorStationVisualStatus; timer: SessionTimerSnapshot | null } {
  if (isMaintenance) return { status: "MAINTENANCE", timer: null };
  if (activeSession) {
    const timer = computeSessionTimer(activeSession, nowMs);
    if (timer.isPaused) return { status: "PAUSED", timer };
    if (timer.isEndingSoon) return { status: "ENDING_SOON", timer };
    return { status: "OCCUPIED", timer };
  }
  if (upcomingBooking && upcomingBooking.status === "confirmed") {
    const startMs = new Date(upcomingBooking.start_time).getTime();
    const minutesUntilStart = (startMs - nowMs) / 60000;
    if (minutesUntilStart <= 30 && minutesUntilStart >= -15) {
      return { status: "PRE_BOOKED", timer: null };
    }
  }
  return { status: "EMPTY", timer: null };
}

// ---- Mobile helpers kept from previous version ----

export function parseTs(value: string | null | undefined): number | null {
  if (!value) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

export interface StationLiveState {
  view: string;
  session: Session | null;
  booking: Booking | null;
  billableSeconds: number;
  remainingSeconds: number | null;
  charges: { net: number; gaming: number; controllers: number; food: number; discount: number; gross: number; hours: number } | null;
}

export function stationLiveState(
  station: Station,
  sessions: Session[],
  bookings: Booking[],
  nowMs: number,
): StationLiveState {
  const session = sessions.find((s) => s.station_id === station.id) ?? null;
  const booking = bookings.find((b) => b.station_id === station.id) ?? null;
  if (session) {
    const timer = computeSessionTimer(session, nowMs);
    const bill = computeSessionBill({
      elapsedSeconds: timer.elapsedSeconds,
      hourlyRate: Number(session.hourly_rate_snapshot ?? 0),
      extraControllers: Number(session.extra_controllers ?? 0),
      extraControllerRate: Number(session.extra_controller_rate_snapshot ?? 0),
      foodSubtotal: Number(session.food_subtotal ?? 0),
      discountType: session.discount_type,
      discountValue: Number(session.discount_value ?? 0),
    });
    const remaining = timer.remainingSeconds;
    const view =
      timer.isPaused ? "paused" : timer.isEndingSoon ? "ending_soon" : "occupied";
    return {
      view,
      session,
      booking,
      billableSeconds: timer.elapsedSeconds,
      remainingSeconds: remaining,
      charges: {
        net: bill.netPayable,
        gaming: bill.gamingCharge,
        controllers: bill.controllerCharge,
        food: bill.foodSubtotal,
        discount: bill.discountAmount,
        gross: bill.grossTotal,
        hours: timer.elapsedSeconds / 3600,
      },
    };
  }
  const visual = resolveStationVisualStatus(undefined, booking ?? undefined, nowMs, station.is_maintenance);
  const view = visual.status === "PRE_BOOKED" ? "pre_booked" : visual.status === "MAINTENANCE" ? "maintenance" : "empty";
  return { view, session: null, booking, billableSeconds: 0, remainingSeconds: null, charges: null };
}

export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

export function formatClock(ms: number | string | null | undefined): string {
  const t = typeof ms === "string" ? parseTs(ms) : ms;
  if (t === null || t === undefined || !Number.isFinite(t)) return "--:--";
  return new Date(t).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true });
}

export function formatMoney(value: number, symbol = "₹"): string {
  const n = Number(value) || 0;
  const body = n.toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  return `${symbol}${body}`;
}