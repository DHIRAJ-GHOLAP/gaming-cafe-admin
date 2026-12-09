"use client";

import { Clock, Gamepad2, Phone, Timer, UserRound } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  formatClock,
  formatDuration,
  formatMoney,
  type StationLiveState,
} from "@/lib/billing";
import { STATION_CATEGORY_LABEL, type Station } from "@/types/database";

const STATUS_META: Record<
  StationLiveState["view"],
  { label: string; accent: string; badge: string; text: string }
> = {
  empty: {
    label: "Empty",
    accent: "border-l-emerald-400",
    badge: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300",
    text: "text-emerald-300",
  },
  occupied: {
    label: "Occupied",
    accent: "border-l-rose-400",
    badge: "border-rose-500/40 bg-rose-500/10 text-rose-300",
    text: "text-rose-200",
  },
  ending_soon: {
    label: "Ending soon",
    accent: "border-l-amber-400",
    badge: "border-amber-500/40 bg-amber-500/10 text-amber-300",
    text: "text-amber-300",
  },
  pre_booked: {
    label: "Pre-booked",
    accent: "border-l-sky-400",
    badge: "border-sky-500/40 bg-sky-500/10 text-sky-300",
    text: "text-sky-300",
  },
};

export function StationCard({
  station,
  state,
  nowMs,
  symbol,
  gameTitles,
  highlighted,
  onSelect,
}: {
  station: Station;
  state: StationLiveState;
  nowMs: number;
  symbol: string;
  gameTitles: Map<string, string>;
  highlighted: boolean;
  onSelect: () => void;
}) {
  const meta = STATUS_META[state.view];
  const session = state.session;
  const paused = session?.status === "paused";
  const games = (session?.game_ids ?? [])
    .map((id) => gameTitles.get(id))
    .filter((t): t is string => Boolean(t));

  return (
    <button
      id={`station-${station.id}`}
      onClick={onSelect}
      className={cn(
        "group relative flex w-full flex-col rounded-lg border border-border border-l-4 bg-card p-4 text-left transition-all",
        "hover:border-zinc-700 hover:bg-[#141417] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50",
        meta.accent,
        state.view === "ending_soon" && "animate-pulse-border",
        highlighted && "ring-2 ring-emerald-400/70 ring-offset-2 ring-offset-background",
      )}
      aria-label={`Slot ${station.slot_number} ${station.name} — ${paused ? "paused" : meta.label}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="num text-2xl font-semibold leading-none text-zinc-500">
            #{station.slot_number}
          </span>
          <div className="leading-tight">
            <p className="text-sm font-semibold tracking-tight text-zinc-100">{station.name}</p>
            <p className="text-[10px] uppercase tracking-[0.16em] text-zinc-500">
              {STATION_CATEGORY_LABEL[station.category]} · {station.floor_zone}
            </p>
          </div>
        </div>
        <span
          className={cn(
            "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.14em]",
            meta.badge,
          )}
        >
          {paused ? "Paused" : meta.label}
        </span>
      </div>

      {/* Timer block */}
      <div className="mt-4 flex-1">
        {state.view === "empty" ? (
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="num text-4xl font-semibold leading-none text-emerald-300">
                OPEN
              </p>
              <p className="mt-2 text-[11px] text-zinc-500">
                Tap to open session · Phase 2
              </p>
            </div>
            <div className="text-right">
              <p className="num text-lg font-medium text-zinc-200">
                {formatMoney(station.hourly_rate, symbol)}
              </p>
              <p className="text-[10px] uppercase tracking-[0.14em] text-zinc-600">per hour</p>
            </div>
          </div>
        ) : null}

        {session ? (
          <>
            <div className="flex items-end justify-between gap-3">
              <div>
                <p
                  className={cn(
                    "num text-4xl font-semibold leading-none",
                    paused ? "text-zinc-400" : meta.text,
                  )}
                >
                  {state.remainingSeconds !== null
                    ? formatDuration(state.remainingSeconds)
                    : formatDuration(state.billableSeconds)}
                </p>
                <p className="mt-2 flex items-center gap-1 text-[10px] uppercase tracking-[0.16em] text-zinc-500">
                  <Timer className="h-3 w-3" />
                  {state.remainingSeconds !== null ? "remaining" : "elapsed · open tab"}
                  <span className="text-zinc-700">|</span>
                  <span className="num normal-case tracking-normal text-zinc-400">
                    {formatDuration(state.billableSeconds)} played
                  </span>
                </p>
              </div>
              <div className="text-right">
                <p className="num text-2xl font-semibold leading-none text-zinc-100">
                  {formatMoney(state.charges?.net ?? 0, symbol)}
                </p>
                <p className="mt-2 text-[10px] uppercase tracking-[0.14em] text-zinc-600">
                  running bill
                </p>
              </div>
            </div>

            <div className="mt-3 space-y-1 border-t border-border/70 pt-2.5 text-[11px]">
              <p className="flex items-center gap-1.5 text-zinc-300">
                <UserRound className="h-3 w-3 text-zinc-500" />
                <span className="truncate">
                  {session.customer_name || "Walk-in"}
                  <span className="text-zinc-500"> · </span>
                  <span className="num text-zinc-400">{session.customer_phone}</span>
                </span>
              </p>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-zinc-500">
                <span className="flex items-center gap-1">
                  <Clock className="h-3 w-3" />
                  {session.expected_end_at
                    ? `ends ${formatClock(session.expected_end_at)}`
                    : "no fixed end"}
                </span>
                {session.extra_controllers > 0 ? (
                  <span>+{session.extra_controllers} controller</span>
                ) : null}
                {games.length ? (
                  <span className="flex min-w-0 items-center gap-1">
                    <Gamepad2 className="h-3 w-3 shrink-0" />
                    <span className="truncate">{games.join(", ")}</span>
                  </span>
                ) : null}
              </div>
            </div>
          </>
        ) : null}

        {state.view === "pre_booked" && state.booking ? (
          <div className="flex h-full flex-col justify-between">
            <div>
              <p className="num text-4xl font-semibold leading-none text-sky-300">
                {formatClock(state.booking.start_time)}
              </p>
              <p className="mt-2 text-[10px] uppercase tracking-[0.16em] text-zinc-500">
                arrival · booking held
              </p>
            </div>
            <div className="mt-3 space-y-1 border-t border-border/70 pt-2.5 text-[11px] text-zinc-400">
              <p className="flex items-center gap-1.5">
                <Phone className="h-3 w-3 text-zinc-500" />
                <span className="num">{state.booking.customer_phone}</span>
                {state.booking.customer_name ? (
                  <span className="text-zinc-500">· {state.booking.customer_name}</span>
                ) : null}
              </p>
              <p className="text-zinc-500">
                {formatMoney(station.hourly_rate, symbol)}/hr · until{" "}
                {formatClock(state.booking.end_time)}
              </p>
            </div>
          </div>
        ) : null}
      </div>
    </button>
  );
}
