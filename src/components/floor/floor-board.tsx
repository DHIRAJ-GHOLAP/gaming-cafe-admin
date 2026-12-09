"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Activity, AlertTriangle, CalendarClock, WifiOff } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatMoney, stationLiveState, type StationLiveState } from "@/lib/billing";
import { supabaseBrowser } from "@/lib/supabase/client";
import { FLOOR_ZONE_LABEL, FLOOR_ZONE_ORDER, type FloorSnapshot, type Station } from "@/types/database";
import { StationCard } from "./station-card";
import { SlotQuickBar } from "./slot-quick-bar";

export function FloorBoard({ snapshot, demo }: { snapshot: FloorSnapshot; demo: boolean }) {
  const router = useRouter();
  const [, setTick] = useState(0);
  const [offset, setOffset] = useState(() => Date.parse(snapshot.server_time) - Date.now());
  const [activeId, setActiveId] = useState<string | null>(null);
  const highlightTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Local animation clock, corrected by the server clock so a skewed device
  // clock cannot drift the countdown.
  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    setOffset(Date.parse(snapshot.server_time) - Date.now());
  }, [snapshot.server_time]);

  const nowMs = Date.now() + offset;

  const gameTitles = useMemo(() => {
    const map = new Map<string, string>();
    for (const g of snapshot.games) map.set(g.id, g.title);
    return map;
  }, [snapshot.games]);

  const states = useMemo(() => {
    const map = new Map<string, StationLiveState>();
    for (const station of snapshot.stations) {
      map.set(station.id, stationLiveState(station, snapshot.sessions, snapshot.bookings, nowMs));
    }
    return map;
  }, [snapshot.stations, snapshot.sessions, snapshot.bookings, nowMs]);

  const jumpTo = useCallback((station: Station) => {
    setActiveId(station.id);
    document
      .getElementById(`station-${station.id}`)
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
    if (highlightTimer.current) clearTimeout(highlightTimer.current);
    highlightTimer.current = setTimeout(() => setActiveId(null), 1800);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const n = Number(e.key);
      if (!Number.isInteger(n) || n < 1 || n > 9) return;
      const station = snapshot.stations.find((s) => s.slot_number === n);
      if (station) {
        e.preventDefault();
        jumpTo(station);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [snapshot.stations, jumpTo]);

  useEffect(() => {
    return () => {
      if (highlightTimer.current) clearTimeout(highlightTimer.current);
    };
  }, []);

  const counts = useMemo(() => {
    const acc = { empty: 0, occupied: 0, ending_soon: 0, pre_booked: 0 };
    for (const state of states.values()) acc[state.view] += 1;
    return acc;
  }, [states]);

  const runningRevenue = useMemo(() => {
    let total = 0;
    for (const state of states.values()) total += state.charges?.net ?? 0;
    return total;
  }, [states]);

  const symbol = snapshot.settings.currency_symbol || "₹";
  const zones = FLOOR_ZONE_ORDER.map((zone) => ({
    zone,
    stations: snapshot.stations.filter((s) => s.floor_zone === zone),
  })).filter((z) => z.stations.length > 0);

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <FloorRealtime enabled={!demo} />

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight">
            <Activity className="h-4 w-4 text-emerald-400" />
            Live Floor
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {snapshot.stations.length} slots · {counts.occupied + counts.ending_soon} in play ·{" "}
            <span className="num">{formatMoney(runningRevenue, symbol)}</span> on open tabs
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <LegendDot className="bg-emerald-400" label={`Empty ${counts.empty}`} />
          <LegendDot className="bg-rose-400" label={`Occupied ${counts.occupied}`} />
          <LegendDot className="bg-amber-400" label={`Ending ${counts.ending_soon}`} />
          <LegendDot className="bg-sky-400" label={`Booked ${counts.pre_booked}`} />
        </div>
      </div>

      <SlotQuickBar
        stations={snapshot.stations}
        states={states}
        activeStationId={activeId}
        onJump={jumpTo}
      />

      {counts.ending_soon > 0 ? (
        <div className="flex items-center gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          {counts.ending_soon === 1
            ? "1 session ends in under 10 minutes — confirm an extension or start checkout."
            : `${counts.ending_soon} sessions end in under 10 minutes — confirm extensions or start checkout.`}
        </div>
      ) : null}

      {zones.map(({ zone, stations }) => {
        const zoneBusy = stations.filter((s) => states.get(s.id)?.session).length;
        return (
          <section key={zone} className="space-y-2.5">
            <div className="flex items-center gap-3">
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-500">
                {FLOOR_ZONE_LABEL[zone]}
              </h3>
              <div className="h-px flex-1 bg-border" />
              <span className="num text-[10px] text-zinc-600">
                {zoneBusy}/{stations.length} busy
              </span>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {stations.map((station) => (
                <StationCard
                  key={station.id}
                  station={station}
                  state={
                    states.get(station.id) ??
                    stationLiveState(station, [], [], nowMs)
                  }
                  nowMs={nowMs}
                  symbol={symbol}
                  gameTitles={gameTitles}
                  highlighted={activeId === station.id}
                  onSelect={() => setActiveId(station.id)}
                />
              ))}
            </div>
          </section>
        );
      })}

      <p className="pt-1 text-center text-[10px] uppercase tracking-[0.16em] text-zinc-600">
        Phase 1 · read-only floor view · session controls ship in Phase 2
      </p>
    </div>
  );
}

function LegendDot({ className, label }: { className: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5 text-[10px] uppercase tracking-[0.14em] text-zinc-500">
      <span className={cn("h-1.5 w-1.5 rounded-full", className)} />
      {label}
    </span>
  );
}

/** Realtime subscriptions (Supabase) with a polling fallback (demo). */
function FloorRealtime({ enabled }: { enabled: boolean }) {
  const router = useRouter();

  useEffect(() => {
    const interval = setInterval(() => router.refresh(), enabled ? 60_000 : 15_000);
    return () => clearInterval(interval);
  }, [enabled, router]);

  useEffect(() => {
    if (!enabled) return;
    let channel: ReturnType<ReturnType<typeof supabaseBrowser>["channel"]> | null = null;
    try {
      const supabase = supabaseBrowser();
      channel = supabase
        .channel("floor-live")
        .on("postgres_changes", { event: "*", schema: "public", table: "sessions" }, () =>
          router.refresh(),
        )
        .on("postgres_changes", { event: "*", schema: "public", table: "stations" }, () =>
          router.refresh(),
        )
        .on("postgres_changes", { event: "*", schema: "public", table: "bookings" }, () =>
          router.refresh(),
        )
        .subscribe();
    } catch {
      // Env missing or websocket blocked — the polling fallback still runs.
    }
    return () => {
      if (channel) {
        try {
          void supabaseBrowser().removeChannel(channel);
        } catch {
          /* noop */
        }
      }
    };
  }, [enabled, router]);

  if (enabled) return null;
  return (
    <div className="flex items-center gap-2 rounded-md border border-border bg-card px-3 py-1.5 text-[10px] uppercase tracking-[0.14em] text-zinc-500">
      <WifiOff className="h-3 w-3" />
      Local demo store · refreshing every 15s · add Supabase keys for realtime
    </div>
  );
}
