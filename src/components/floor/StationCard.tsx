'use client';

import {
  Car,
  Gamepad2,
  Cpu,
  Monitor,
  Clock,
  PauseCircle,
  CalendarClock,
  Phone,
  Sparkles,
} from 'lucide-react';
import { cn, formatCurrency, formatDurationClock } from '@/lib/utils';
import { computeSessionBill, resolveStationVisualStatus } from '@/lib/billing';
import { Badge } from '@/components/ui/badge';
import type {
  Booking,
  Customer,
  GameCatalogItem,
  Session,
  Station,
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
  EMPTY: {
    card: 'border-emerald-500/40 hover:border-emerald-400 bg-[#111114]',
    slotBadge: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
    pill: 'emerald' as const,
    label: 'AVAILABLE',
  },
  OCCUPIED: {
    card: 'border-rose-500/50 hover:border-rose-400 bg-[#141013]',
    slotBadge: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
    pill: 'rose' as const,
    label: 'OCCUPIED',
  },
  ENDING_SOON: {
    card: 'border-amber-500 animate-ending-soon bg-[#15120D]',
    slotBadge: 'bg-amber-500/20 text-amber-300 border-amber-500/50',
    pill: 'amber' as const,
    label: 'ENDING SOON',
  },
  PRE_BOOKED: {
    card: 'border-sky-500/50 hover:border-sky-400 bg-[#101318]',
    slotBadge: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
    pill: 'sky' as const,
    label: 'PRE-BOOKED',
  },
  PAUSED: {
    card: 'border-amber-500/45 hover:border-amber-400 bg-[#13120F]',
    slotBadge: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
    pill: 'amber' as const,
    label: 'PAUSED',
  },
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
    nowMs
  );
  const style = STATUS_STYLES[status];

  const CategoryIcon =
    station.category === 'driving_sim'
      ? Car
      : station.category === 'ps5'
        ? Gamepad2
        : station.category === 'rc_zone'
          ? Cpu
          : Monitor;

  const liveBill =
    activeSession && timer
      ? computeSessionBill({
          elapsedSeconds: timer.elapsedSeconds,
          hourlyRate: activeSession.hourly_rate_snapshot,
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
        'w-full text-left rounded-xl border p-4 transition-all cursor-pointer flex flex-col justify-between min-h-[208px]',
        style.card,
        selected && 'ring-2 ring-zinc-200/70'
      )}
    >
      {/* Top Row: #Slot + Station Name + Status Pill */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={cn(
              'h-11 w-11 rounded-lg border flex items-center justify-center font-mono text-lg font-bold tabular-nums shrink-0',
              style.slotBadge
            )}
          >
            #{station.slot_number}
          </div>
          <div className="min-w-0">
            <h3 className="text-base font-bold text-zinc-50 truncate">
              {station.name}
            </h3>
            <p className="text-xs text-zinc-400 flex items-center gap-1.5 mt-0.5">
              <CategoryIcon className="h-3.5 w-3.5 shrink-0" />
              <span className="capitalize">{station.floor_zone} Zone</span>
              <span>•</span>
              <span className="tabular-nums">
                {formatCurrency(station.hourly_rate, currencySymbol)}/hr
              </span>
            </p>
          </div>
        </div>

        <Badge variant={style.pill} className="shrink-0">
          {style.label}
        </Badge>
      </div>

      {/* Middle: Live Timer / Booking / Empty Callout */}
      <div className="my-4">
        {activeSession && timer ? (
          <div className="flex items-end justify-between gap-2">
            <div>
              <p className="text-[11px] uppercase tracking-widest text-zinc-400 flex items-center gap-1">
                {timer.isPaused ? (
                  <>
                    <PauseCircle className="h-3.5 w-3.5 text-amber-400" />
                    Timer Paused
                  </>
                ) : timer.remainingSeconds !== null ? (
                  <>
                    <Clock className="h-3.5 w-3.5" />
                    {timer.isOvertime ? 'Overtime' : 'Remaining'}
                  </>
                ) : (
                  <>
                    <Clock className="h-3.5 w-3.5" />
                    Elapsed (Open)
                  </>
                )}
              </p>
              <p
                className={cn(
                  'font-mono text-3xl font-bold tracking-tight tabular-nums mt-0.5',
                  status === 'ENDING_SOON'
                    ? 'text-amber-300'
                    : status === 'PAUSED'
                      ? 'text-amber-200'
                      : 'text-zinc-50'
                )}
              >
                {timer.remainingSeconds !== null
                  ? formatDurationClock(timer.remainingSeconds)
                  : formatDurationClock(timer.elapsedSeconds)}
              </p>
            </div>

            {liveBill && (
              <div className="text-right">
                <p className="text-[11px] uppercase tracking-widest text-zinc-400">
                  Live Bill
                </p>
                <p className="font-mono text-2xl font-bold tabular-nums text-emerald-300">
                  {formatCurrency(liveBill.netPayable, currencySymbol)}
                </p>
              </div>
            )}
          </div>
        ) : status === 'PRE_BOOKED' && upcomingBooking ? (
          <div className="rounded-lg border border-sky-500/30 bg-sky-500/10 p-3 space-y-1">
            <p className="text-xs font-semibold text-sky-300 flex items-center gap-1.5">
              <CalendarClock className="h-3.5 w-3.5" />
              Arriving{' '}
              {new Date(upcomingBooking.start_time).toLocaleTimeString('en-IN', {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </p>
            <p className="text-sm font-mono text-zinc-100 tabular-nums">
              {upcomingBooking.customer_phone}
            </p>
          </div>
        ) : (
          <div className="rounded-lg border border-dashed border-emerald-500/30 bg-emerald-500/5 px-3 py-3 flex items-center justify-between">
            <span className="text-xs font-medium text-emerald-300 flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5" />
              Ready for Walk-In
            </span>
            <span className="text-xs font-mono text-zinc-400 tabular-nums">
              Press {station.slot_number <= 9 ? station.slot_number : 'Click'}
            </span>
          </div>
        )}
      </div>

      {/* Footer: Customer + Active Games */}
      <div className="pt-2.5 border-t border-zinc-800/80 flex items-center justify-between gap-2 text-xs text-zinc-400">
        {activeSession ? (
          <>
            <span className="flex items-center gap-1.5 truncate text-zinc-200 font-medium">
              <Phone className="h-3 w-3 text-zinc-400 shrink-0" />
              <span className="truncate">
                {customer?.name
                  ? `${customer.name} (${activeSession.customer_phone})`
                  : activeSession.customer_phone}
              </span>
            </span>
            <span className="truncate max-w-[45%] text-right text-zinc-400">
              {activeGameTitles.length > 0
                ? activeGameTitles.join(', ')
                : activeSession.extra_controllers > 0
                  ? `+${activeSession.extra_controllers} Pad`
                  : 'Open Seat'}
            </span>
          </>
        ) : (
          <>
            <span>Slot #{station.slot_number}</span>
            <span>
              {station.extra_controller_rate > 0
                ? `+Pad ${formatCurrency(station.extra_controller_rate, currencySymbol)}/hr`
                : 'Standard Rig'}
            </span>
          </>
        )}
      </div>
    </button>
  );
}
