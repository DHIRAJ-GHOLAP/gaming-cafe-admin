import type {
  Booking,
  CafeSettings,
  DiscountType,
  FloorStationVisualStatus,
  Session,
  StationCategory,
} from '@/types/database';

export interface SessionTimerSnapshot {
  elapsedSeconds: number;
  remainingSeconds: number | null;
  isOvertime: boolean;
  isEndingSoon: boolean;
  isPaused: boolean;
}

/** Pure server-timestamp timer calculation. Never relies on client interval counters; always derives from server timestamps: started_at, expected_end_at, paused_at, total_paused_seconds. */
export function computeSessionTimer(
  session: Pick<
    Session,
    'started_at' | 'expected_end_at' | 'paused_at' | 'total_paused_seconds' | 'status' | 'actual_end_at'
  >,
  nowMs: number = Date.now()
): SessionTimerSnapshot {
  const startMs = new Date(session.started_at).getTime();
  const totalPausedSec = Math.max(0, Number(session.total_paused_seconds) || 0);
  const isPaused = session.status === 'paused' && Boolean(session.paused_at);

  const effectiveEndRefMs = session.actual_end_at
    ? new Date(session.actual_end_at).getTime()
    : isPaused && session.paused_at
      ? new Date(session.paused_at).getTime()
      : nowMs;

  const rawElapsedSec = Math.floor((effectiveEndRefMs - startMs) / 1000);
  const elapsedSeconds = Math.max(0, rawElapsedSec - totalPausedSec);

  if (!session.expected_end_at) {
    return {
      elapsedSeconds,
      remainingSeconds: null,
      isOvertime: false,
      isEndingSoon: false,
      isPaused,
    };
  }

  // Note: When resuming from pause, expected_end_at should be shifted forward by pause duration,
  // OR if paused right now, remaining time stays frozen at expected_end_at - paused_at.
  const expectedEndMs = new Date(session.expected_end_at).getTime();
  const diffSec = Math.floor((expectedEndMs - effectiveEndRefMs) / 1000);
  const isOvertime = diffSec < 0;
  const remainingSeconds = Math.max(0, diffSec);
  const isEndingSoon = !isPaused && diffSec <= 10 * 60; // <= 10 mins remaining (or overtime)

  return {
    elapsedSeconds,
    remainingSeconds,
    isOvertime,
    isEndingSoon,
    isPaused,
  };
}

export interface ControllerEventLike {
  started_at: string;
  ended_at: string | null;
}

/** Active seconds for each extra player, clipped to the session window.
 *  A player is billed from the time they join until they are removed.
 *
 *  The cap applies to each player, never to the sum: two players who play at
 *  the same time each pay for that time. Capping the sum would charge only one
 *  of them. */
export function computeControllerSeconds(params: {
  events: ControllerEventLike[];
  sessionStartMs: number;
  effectiveEndMs: number;
  maxSeconds?: number;
}): number {
  let total = 0;
  for (const event of params.events) {
    const start = Math.max(
      params.sessionStartMs,
      new Date(event.started_at).getTime()
    );
    const end = Math.min(
      params.effectiveEndMs,
      event.ended_at ? new Date(event.ended_at).getTime() : params.effectiveEndMs
    );
    if (end <= start) continue;
    let seconds = Math.floor((end - start) / 1000);
    if (params.maxSeconds !== undefined) {
      seconds = Math.min(seconds, Math.max(0, params.maxSeconds));
    }
    total += seconds;
  }
  return total;
}

export interface LiveBillBreakdown {
  gamingCharge: number;
  controllerCharge: number;
  gamingSubtotal: number;
  foodSubtotal: number;
  grossTotal: number;
  discountAmount: number;
  netPayable: number;
  /** Advance already collected on the linked booking. */
  advanceAmount: number;
  /** What the customer still pays at the counter. */
  balanceDue: number;
}

/** Pure billing calculator for live & closed sessions. */
export function computeSessionBill(params: {
  elapsedSeconds: number;
  hourlyRate: number;
  extraControllers: number;
  extraControllerRate: number;
  /** Total active seconds of all extra players. When set, it replaces the
   *  flat "count × session time" charge, so players added or removed during
   *  the session pay only for their own time. */
  controllerSeconds?: number;
  foodSubtotal: number;
  discountType?: DiscountType | null;
  discountValue?: number;
  /** Advance paid at booking time, deducted from the payable total. */
  advancePaid?: number;
}): LiveBillBreakdown {
  const hours = Math.max(0, params.elapsedSeconds) / 3600;
  const gamingCharge = Math.round(hours * Math.max(0, params.hourlyRate));
  const controllerCharge =
    params.controllerSeconds !== undefined
      ? Math.round(
          (Math.max(0, params.controllerSeconds) / 3600) *
            Math.max(0, params.extraControllerRate)
        )
      : Math.round(
          hours * Math.max(0, params.extraControllers) * Math.max(0, params.extraControllerRate)
        );
  const gamingSubtotal = gamingCharge + controllerCharge;
  const foodSubtotal = Math.max(0, Math.round(params.foodSubtotal));
  const grossTotal = gamingSubtotal + foodSubtotal;

  const rawDiscountVal = Math.max(0, Number(params.discountValue) || 0);
  let discountAmount = 0;
  if (params.discountType === 'percent') {
    discountAmount = Math.round((grossTotal * Math.min(100, rawDiscountVal)) / 100);
  } else {
    discountAmount = Math.round(Math.min(grossTotal, rawDiscountVal));
  }

  const netPayable = Math.max(0, grossTotal - discountAmount);
  const advanceAmount = Math.min(
    netPayable,
    Math.max(0, Math.round(Number(params.advancePaid) || 0))
  );
  const balanceDue = Math.max(0, netPayable - advanceAmount);

  return {
    gamingCharge,
    controllerCharge,
    gamingSubtotal,
    foodSubtotal,
    grossTotal,
    discountAmount,
    netPayable,
    advanceAmount,
    balanceDue,
  };
}

export interface PricingSettings {
  single_player_hourly_rate: number;
  multiplayer_hourly_rate: number;
  extra_controller_hourly_rate: number;
  special_game_hourly_rate: number;
  simulator_hourly_rate: number;
}

/** Fallback rates, used when the settings row has no value (e.g. before migration 010). */
export const DEFAULT_PRICING: PricingSettings = {
  single_player_hourly_rate: 99,
  multiplayer_hourly_rate: 90,
  extra_controller_hourly_rate: 90,
  special_game_hourly_rate: 149,
  simulator_hourly_rate: 149,
};

function toRate(value: unknown, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

/** Merge saved settings with defaults. Invalid values fall back; 0 stays 0 (free). */
/** Whether happy hour is currently active given settings and a reference time. */
export function isHappyHourActive(
  settings?: Partial<CafeSettings> | null,
  now: Date = new Date()
): boolean {
  if (!settings?.happy_hour_enabled) return false;
  const start = settings.happy_hour_start;
  const end = settings.happy_hour_end;
  if (!start || !end) return false;
  const toMinutes = (t: string) => {
    const [h, m] = t.split(':').map((x) => Number(x));
    if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
    return h * 60 + m;
  };
  const s = toMinutes(start);
  const e = toMinutes(end);
  if (s === null || e === null) return false;
  const nowMin = now.getHours() * 60 + now.getMinutes();
  if (s <= e) {
    return nowMin >= s && nowMin < e;
  }
  // Crosses midnight.
  return nowMin >= s || nowMin < e;
}

/** Discount percent configured for happy hour, default 50. */
export function happyHourDiscountPercent(
  settings?: Partial<CafeSettings> | null
): number {
  const n = Number(settings?.happy_hour_discount_percent);
  return Number.isFinite(n) && n >= 0 ? n : 50;
}

export function resolvePricingSettings(
  settings?: Partial<PricingSettings> | null
): PricingSettings {
  return {
    single_player_hourly_rate: toRate(
      settings?.single_player_hourly_rate,
      DEFAULT_PRICING.single_player_hourly_rate
    ),
    multiplayer_hourly_rate: toRate(
      settings?.multiplayer_hourly_rate,
      DEFAULT_PRICING.multiplayer_hourly_rate
    ),
    extra_controller_hourly_rate: toRate(
      settings?.extra_controller_hourly_rate,
      DEFAULT_PRICING.extra_controller_hourly_rate
    ),
    special_game_hourly_rate: toRate(
      settings?.special_game_hourly_rate,
      DEFAULT_PRICING.special_game_hourly_rate
    ),
    simulator_hourly_rate: toRate(
      settings?.simulator_hourly_rate,
      DEFAULT_PRICING.simulator_hourly_rate
    ),
  };
}

/** Pick the hourly rate for a new session.
 *
 *  Order of precedence:
 *  1. Driving simulator station -> simulator_hourly_rate.
 *  2. Extra controllers (multiplayer) -> multiplayer_hourly_rate, and each extra
 *     controller adds extra_controller_hourly_rate per hour.
 *  3. Otherwise -> single_player_hourly_rate.
 *  4. A priced game title in games_catalog raises the rate to its own price.
 *  5. A selected title with no catalog price uses special_game_hourly_rate.
 *
 *  When a settings value is missing, the station's own rate is the fallback.
 *  The result is saved as hourly_rate_snapshot, so a later rate edit never
 *  changes a running session.
 */
export function resolveEffectiveHourlyRate(params: {
  stationRate: number;
  titleRates?: number[];
  extraControllers?: number;
  stationCategory?: StationCategory;
  settings?: Partial<PricingSettings> | null;
}): number {
  const pricing = resolvePricingSettings(params.settings);
  const stationRate = toRate(params.stationRate, 0);
  const extraControllers = Math.max(0, Math.floor(toRate(params.extraControllers, 0)));
  const rawTitleRates = params.titleRates ?? [];
  const titleRates = rawTitleRates.map((r) => toRate(r, 0)).filter((r) => r > 0);

  const configured =
    params.stationCategory === 'driving_sim'
      ? params.settings?.simulator_hourly_rate
      : extraControllers > 0
        ? params.settings?.multiplayer_hourly_rate
        : params.settings?.single_player_hourly_rate;

  let base =
    configured === undefined || configured === null
      ? stationRate
      : toRate(configured, stationRate);

  // Multiplayer uses one rate for every player. A premium game price must not
  // make the first player pay more than the others.
  if (extraControllers === 0) {
    if (titleRates.length > 0) {
      // A premium title (GTA 6, God of War) carries its own price and wins.
      base = Math.max(base, ...titleRates);
    } else if (rawTitleRates.length > 0) {
      // The chosen title has no catalog price: bill it at the special game rate.
      base = Math.max(base, pricing.special_game_hourly_rate);
    }
  }

  return base;
}

/** Calculate extra controller charge based on the extra controller rate from settings. */
export function computeExtraControllerCharge({
  elapsedSeconds,
  extraControllers,
  settings,
}: {
  elapsedSeconds: number;
  extraControllers: number;
  settings: {
    extra_controller_hourly_rate: number;
  };
}): number {
  const hours = Math.max(0, elapsedSeconds) / 3600;
  return Math.round(hours * extraControllers * Math.max(0, settings.extra_controller_hourly_rate));
}

/** Determine visual status of a floor station.
 *  - EMPTY -> Emerald Green
 *  - OCCUPIED -> Rose Red
 *  - ENDING_SOON (<10m remaining) -> Amber / Pulsing Border
 *  - PRE_BOOKED (upcoming confirmed booking within 30 mins) -> Sky Blue
 *  - PAUSED -> Amber/Paused badge
 *  - MAINTENANCE -> Amber
 */
export function resolveStationVisualStatus(
  activeSession: Session | undefined,
  upcomingBooking: Booking | undefined,
  nowMs: number = Date.now(),
  isMaintenance: boolean = false
): {
  status: FloorStationVisualStatus;
  timer: SessionTimerSnapshot | null;
} {
  if (isMaintenance) {
    return { status: 'MAINTENANCE', timer: null };
  }

  if (activeSession) {
    const timer = computeSessionTimer(activeSession, nowMs);
    if (timer.isPaused) {
      return { status: 'PAUSED', timer };
    }
    if (timer.isEndingSoon) {
      return { status: 'ENDING_SOON', timer };
    }
    return { status: 'OCCUPIED', timer };
  }

  if (upcomingBooking && upcomingBooking.status === 'confirmed') {
    const startMs = new Date(upcomingBooking.start_time).getTime();
    const minutesUntilStart = (startMs - nowMs) / 60000;
    if (minutesUntilStart <= 30 && minutesUntilStart >= -15) {
      return { status: 'PRE_BOOKED', timer: null };
    }
  }

  return { status: 'EMPTY', timer: null };
}