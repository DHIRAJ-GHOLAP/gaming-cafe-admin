'use client';

import { cn, formatCurrency, formatDurationClock } from '@/lib/utils';
import {
  computeSessionBill,
  resolveEffectiveHourlyRate,
  resolveStationVisualStatus,
} from '@/lib/billing';
import type {
  Booking,
  Customer,
  GameCatalogItem,
  Session,
  Station,
  StationCategory,
} from '@/types/database';

interface StationCardProps {
  station: Station;
  activeSession?: Session;
  customer?: Customer;
  upcomingBooking?: Booking;
  foodSubtotal: number;
  gamesMap: Map<string, GameCatalogItem>;
  currencySymbol: string;
  nowMs: number;
  selected?: boolean;
  onSelect: (station: Station) => void;
}

const STATUS_STYLES = {
  EMPTY: { dot: 'bg-emerald-400', text: 'text-emerald-300', label: 'Available' },
  OCCUPIED: { dot: 'bg-rose-400', text: 'text-rose-300', label: 'Occupied' },
  ENDING_SOON: {
    dot: 'bg-amber-400 animate-ending-soon',
    text: 'text-amber-300',
    label: 'Ending soon',
  },
  PRE_BOOKED: { dot: 'bg-sky-400', text: 'text-sky-300', label: 'Pre-booked' },
  PAUSED: { dot: 'bg-amber-300', text: 'text-amber-200', label: 'Paused' },
  MAINTENANCE: { dot: 'bg-zinc-500', text: 'text-zinc-400', label: 'Maintenance' },
};

const CATEGORY_LABELS: Record<StationCategory, string> = {
  driving_sim: 'Simulator',
  ps5: 'PS5',
  rc_zone: 'RC arena',
  other: 'Station',
};

export function StationCard({
  station,
  activeSession,
  customer,
  upcomingBooking,
  foodSubtotal,
  gamesMap,
  currencySymbol,
  nowMs,
  selected,
  onSelect,
}: StationCardProps) {
  const { status, timer } = resolveStationVisualStatus(
    activeSession,
    upcomingBooking,
    nowMs,
    station.is_maintenance
  );
  const style = STATUS_STYLES[status];

  const titleRates =
    activeSession?.game_ids
      ?.map((gid) => Number(gamesMap.get(gid)?.hourly_rate || 0))
      .filter((r) => r > 0) ?? [];

  // Premium titles (GTA 6, God of War) bill at their own higher rate.
  const effectiveRate = activeSession
    ? resolveEffectiveHourlyRate(activeSession.hourly_rate_snapshot, titleRates)
    : station.hourly_rate;

  const liveBill =
    activeSession && timer
      ? computeSessionBill({
          elapsedSeconds: timer.elapsedSeconds,
          hourlyRate: effectiveRate,
          extraControllers: activeSession.extra_controllers,
          extraControllerRate: activeSession.extra_controller_rate_snapshot,
          foodSubtotal,
          discountType: activeSession.discount_type,
          discountValue: activeSession.discount_value,
        })
      : null;

  const activeGameTitles =
    activeSession?.game_ids
      ?.map((gid) => gamesMap.get(gid)?.title)
      .filter(Boolean) ?? [];

  return (
    <button
      type="button"
      onClick={() => onSelect(station)}
      className={cn(
        'w-full min-h-[172px] text-left flex flex-col justify-between gap-3 rounded-lg border border-[#1e1e22] bg-[#0e0e10] p-4 transition-colors hover:border-[#34343a] cursor-pointer',
        selected && 'border-[#5a5a63]'
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[11px] text-zinc-500 tabular-nums">
          #{String(station.slot_number).padStart(2, '0')}
        </span>
        <span
          className={cn(
            'flex items-center gap-1.5 text-[10px] uppercase tracking-[0.14em] font-medium',
            style.text
          )}
        >
          <span className={cn('h-1.5 w-1.5 rounded-full', style.dot)} />
          {style.label}
        </span>
      </div>

      <div className="min-w-0">
        <h3 className="text-sm font-medium text-zinc-100 truncate">
          {station.name}
        </h3>
        <p className="text-[11px] text-zinc-500 truncate">
          {CATEGORY_LABELS[station.category]} &middot;{' '}
          <span className="tabular-nums">
            {formatCurrency(effectiveRate, currencySymbol)}/hr
          </span>
        </p>
      </div>

      <div className="min-h-[34px]">
        {activeSession && timer ? (
          <div className="flex items-end justify-between gap-2">
            <p
              className={cn(
                'font-mono text-2xl leading-none tabular-nums tracking-tight',
                status === 'PAUSED' ? 'text-amber-200' : 'text-zinc-50'
              )}
            >
              {timer.remainingSeconds !== null
                ? formatDurationClock(timer.remainingSeconds)
                : formatDurationClock(timer.elapsedSeconds)}
            </p>
            {liveBill && (
              <p className="font-mono text-sm tabular-nums text-zinc-400">
                {formatCurrency(liveBill.netPayable, currencySymbol)}
              </p>
            )}
          </div>
        ) : status === 'PRE_BOOKED' && upcomingBooking ? (
          <p className="text-xs text-sky-300/90 tabular-nums">
            Arrives{' '}
            {new Date(upcomingBooking.start_time).toLocaleTimeString('en-IN', {
              hour: '2-digit',
              minute: '2-digit',
            })}
          </p>
        ) : (
          <p className="text-xs text-zinc-600">Open</p>
        )}
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-[#1e1e22] pt-2.5 text-[11px] text-zinc-500">
        {activeSession ? (
          <>
            <span className="truncate text-zinc-400">
              {customer?.name || activeSession.customer_phone}
            </span>
            <span className="truncate text-right">
              {activeGameTitles.length > 0
                ? activeGameTitles.join(', ')
                : activeSession.extra_controllers > 0
                  ? `+${activeSession.extra_controllers} pad`
                  : 'No game'}
            </span>
          </>
        ) : (
          <>
            <span className="truncate">
              {station.floor_zone === 'left' ? 'Left wall' : 'Right wall'}
            </span>
            <span className="truncate text-right">
              {timer ? '' : 'Tap to open'}
            </span>
          </>
        )}
      </div>
    </button>
  );
}
