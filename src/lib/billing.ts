import type {
  Booking,
  DiscountType,
  FloorStationVisualStatus,
  Session,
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

export interface LiveBillBreakdown {
  gamingCharge: number;
  controllerCharge: number;
  gamingSubtotal: number;
  foodSubtotal: number;
  grossTotal: number;
  discountAmount: number;
  netPayable: number;
}

/** Pure billing calculator for live & closed sessions. */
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

  return {
    gamingCharge,
    controllerCharge,
    gamingSubtotal,
    foodSubtotal,
    grossTotal,
    discountAmount,
    netPayable,
  };
}

/** Resolve the effective hourly rate based on session type and cafe settings.
 *  Uses cafe_settings pricing configuration for admin-tweakable rates.
 * 
 *  Pricing logic:
 *  - Single player: single_player_hourly_rate from settings
 *  - Multiplayer: multiplayer_hourly_rate from settings (per-session, billed at this rate)
 *  - Extra controllers: extra_controller_hourly_rate × number of extra controllers
 *  - Special games (GTA 6, God of War): special_game_hourly_rate overrides station rate
 *  - Simulators: simulator_hourly_rate (same as special games)
 * 
 *  The base rate is determined by the session's station category and game titles.
 *  Special games and simulators always use their dedicated rate, overriding the station rate.
 */
export function resolveEffectiveHourlyRate(
  stationRate: number,
  titleRates: number[] = [],
  settings?: {
    single_player_hourly_rate: number;
    multiplayer_hourly_rate: number;
    extra_controller_hourly_rate: number;
    special_game_hourly_rate: number;
    simulator_hourly_rate: number;
  }
): number {
  // If special game or simulator title rates are provided, use the maximum of those
  // as they override the station rate entirely
  const maxTitleRate = Math.max(
    0,
    ...titleRates.map((r) => Math.max(0, Number(r) || 0)),
    settings?.special_game_hourly_rate || 0,
    settings?.simulator_hourly_rate || 0
  );

  // Determine base rate based on session type:
  // - If there are title rates (specific games attached), use the max title rate
  // - Otherwise, use the station rate
  const baseRate = titleRates.length > 0 ? maxTitleRate : stationRate;

  // Return the effective rate: max of base rate and any configured special rates
  return Math.max(baseRate, maxTitleRate, settings?.single_player_hourly_rate || 0, settings?.multiplayer_hourly_rate || 0);
}

/** Get the hourly rate for a session based on its type and configuration.
 *  This considers the session's status (single player vs multiplayer) and attached games.
 */
export function getSessionHourlyRate(
  session: Session,
  settings: {
    single_player_hourly_rate: number;
    multiplayer_hourly_rate: number;
    extra_controller_hourly_rate: number;
    special_game_hourly_rate: number;
    simulator_hourly_rate: number;
  }
): number {
  // Check if session has special game titles attached
  const hasSpecialGame = session.game_ids && session.game_ids.length > 0;
  const hasSimulator = session.game_ids && session.game_ids.some(
    (gid) => gid && /simulator|flight|racing|arcade/i.test(gid)
  );

  // If special game or simulator, use the special game rate
  if (hasSpecialGame || hasSimulator) {
    return Math.max(
      0,
      settings.special_game_hourly_rate,
      settings.simulator_hourly_rate
    );
  }

  // Determine if this is a multiplayer session
  // Multiplayer sessions have extra_controllers > 0 or multiple players
  const isMultiplayer = session.extra_controllers > 0 || (session.extra_controllers === undefined);

  // Use the appropriate rate based on session type
  if (isMultiplayer) {
    return Math.max(0, settings.multiplayer_hourly_rate);
  }

  // Single player default rate
  return Math.max(0, settings.single_player_hourly_rate);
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