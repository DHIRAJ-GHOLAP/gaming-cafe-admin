'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Keyboard,
  Layers,
  LayoutGrid,
  Settings,
  X,
  Clock,
  Phone,
  Sparkles,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { cn, formatCurrency, formatDurationClock } from '@/lib/utils';
import { computeSessionBill, resolveStationVisualStatus } from '@/lib/billing';
import { StationCard } from '@/components/floor/StationCard';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type {
  Booking,
  CafeSettings,
  Customer,
  FloorZone,
  GameCatalogItem,
  Session,
  SessionFoodOrder,
  Station,
} from '@/types/database';

interface FloorGridProps {
  isOwnerRole: boolean;
  initialSettings: CafeSettings;
  initialStations: Station[];
  initialSessions: Session[];
  initialFoodOrders: SessionFoodOrder[];
  initialBookings: Booking[];
  initialGames: GameCatalogItem[];
  initialCustomers: Customer[];
}

const ZONE_ORDER: FloorZone[] = ['left', 'center', 'right', 'front'];
const ZONE_TITLES: Record<FloorZone, string> = {
  left: 'Left Zone',
  center: 'Center Zone',
  right: 'Right Zone',
  front: 'Front Zone',
};

export function FloorGrid({
  isOwnerRole,
  initialSettings,
  initialStations,
  initialSessions,
  initialFoodOrders,
  initialBookings,
  initialGames,
  initialCustomers,
}: FloorGridProps) {
  const [settings, setSettings] = useState<CafeSettings>(initialSettings);
  const [stations, setStations] = useState<Station[]>(initialStations);
  const [sessions, setSessions] = useState<Session[]>(initialSessions);
  const [foodOrders, setFoodOrders] =
    useState<SessionFoodOrder[]>(initialFoodOrders);
  const [bookings, setBookings] = useState<Booking[]>(initialBookings);
  const [games, setGames] = useState<GameCatalogItem[]>(initialGames);
  const [customers, setCustomers] = useState<Customer[]>(initialCustomers);

  const [groupByZone, setGroupByZone] = useState(true);
  const [selectedStation, setSelectedStation] = useState<Station | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // 1-second UI tick; calculations derive strictly from server timestamps
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  // Supabase Realtime sync across all counter PCs & owner mobile
  useEffect(() => {
    const supabase = createClient();

    async function refreshFloorData() {
      const [
        { data: nextStations },
        { data: nextSessions },
        { data: nextFood },
        { data: nextBookings },
        { data: nextGames },
        { data: nextCustomers },
        { data: nextSettings },
      ] = await Promise.all([
        supabase
          .from('stations')
          .select('*')
          .eq('is_active', true)
          .order('grid_order', { ascending: true })
          .order('slot_number', { ascending: true })
          .returns<Station[]>(),
        supabase
          .from('sessions')
          .select('*')
          .in('status', ['active', 'paused'])
          .returns<Session[]>(),
        supabase
          .from('session_food_orders')
          .select('*')
          .returns<SessionFoodOrder[]>(),
        supabase
          .from('bookings')
          .select('*')
          .eq('status', 'confirmed')
          .returns<Booking[]>(),
        supabase.from('games_catalog').select('*').returns<GameCatalogItem[]>(),
        supabase.from('customers').select('*').returns<Customer[]>(),
        supabase.from('cafe_settings').select('*').eq('id', 1).single<CafeSettings>(),
      ]);

      if (nextStations) setStations(nextStations);
      if (nextSessions) setSessions(nextSessions);
      if (nextFood) setFoodOrders(nextFood);
      if (nextBookings) setBookings(nextBookings);
      if (nextGames) setGames(nextGames);
      if (nextCustomers) setCustomers(nextCustomers);
      if (nextSettings) setSettings(nextSettings);
    }

    const channel = supabase
      .channel('live-floor-sync')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'stations' },
        () => refreshFloorData()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'sessions' },
        () => refreshFloorData()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'session_food_orders' },
        () => refreshFloorData()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'bookings' },
        () => refreshFloorData()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'games_catalog' },
        () => refreshFloorData()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'cafe_settings' },
        () => refreshFloorData()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  const orderedStations = useMemo(
    () =>
      [...stations]
        .filter((s) => s.is_active)
        .sort((a, b) => a.grid_order - b.grid_order || a.slot_number - b.slot_number),
    [stations]
  );

  const sessionByStation = useMemo(() => {
    const map = new Map<string, Session>();
    for (const s of sessions) {
      if (s.status === 'active' || s.status === 'paused') {
        map.set(s.station_id, s);
      }
    }
    return map;
  }, [sessions]);

  const foodSubtotalBySession = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of foodOrders) {
      map.set(
        item.session_id,
        (map.get(item.session_id) || 0) + Number(item.line_total || 0)
      );
    }
    return map;
  }, [foodOrders]);

  const upcomingBookingByStation = useMemo(() => {
    const map = new Map<string, Booking>();
    const sorted = [...bookings]
      .filter((b) => b.status === 'confirmed')
      .sort(
        (a, b) =>
          new Date(a.start_time).getTime() - new Date(b.start_time).getTime()
      );
    for (const b of sorted) {
      if (!map.has(b.station_id)) {
        map.set(b.station_id, b);
      }
    }
    return map;
  }, [bookings]);

  const gamesMap = useMemo(
    () => new Map(games.map((g) => [g.id, g])),
    [games]
  );

  const customersMap = useMemo(
    () => new Map(customers.map((c) => [c.phone, c])),
    [customers]
  );

  // Keyboard shortcuts 1-9 for instant slot selection
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        target?.isContentEditable
      ) {
        return;
      }
      if (e.key === 'Escape') {
        setSelectedStation(null);
        return;
      }
      if (/^[1-9]$/.test(e.key)) {
        const slotNum = Number(e.key);
        const match = orderedStations.find((s) => s.slot_number === slotNum);
        if (match) {
          setSelectedStation(match);
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [orderedStations]);

  // Floor status counts
  const summary = useMemo(() => {
    const counts = {
      total: orderedStations.length,
      empty: 0,
      occupied: 0,
      endingSoon: 0,
      preBooked: 0,
    };
    for (const station of orderedStations) {
      const { status } = resolveStationVisualStatus(
        sessionByStation.get(station.id),
        upcomingBookingByStation.get(station.id),
        nowMs
      );
      if (status === 'EMPTY') counts.empty++;
      else if (status === 'ENDING_SOON') counts.endingSoon++;
      else if (status === 'PRE_BOOKED') counts.preBooked++;
      else counts.occupied++;
    }
    return counts;
  }, [orderedStations, sessionByStation, upcomingBookingByStation, nowMs]);

  const selectedSession = selectedStation
    ? sessionByStation.get(selectedStation.id)
    : undefined;
  const selectedBooking = selectedStation
    ? upcomingBookingByStation.get(selectedStation.id)
    : undefined;
  const selectedVisual = selectedStation
    ? resolveStationVisualStatus(selectedSession, selectedBooking, nowMs)
    : null;
  const selectedBill =
    selectedSession && selectedVisual?.timer
      ? computeSessionBill({
          elapsedSeconds: selectedVisual.timer.elapsedSeconds,
          hourlyRate: selectedSession.hourly_rate_snapshot,
          extraControllers: selectedSession.extra_controllers,
          extraControllerRate: selectedSession.extra_controller_rate_snapshot,
          foodSubtotal: foodSubtotalBySession.get(selectedSession.id) || 0,
          discountType: selectedSession.discount_type,
          discountValue: selectedSession.discount_value,
        })
      : null;

  return (
    <div className="space-y-6">
      {/* Header & Summary Strip */}
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-50">
            Live Floor Board
          </h1>
          <p className="text-sm text-zinc-400">
            {settings.cafe_name} &bull; {summary.total} active stations synced in real time
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-300 tabular-nums">
            {summary.empty} Available
          </div>
          <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-300 tabular-nums">
            {summary.occupied} Occupied
          </div>
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-300 tabular-nums">
            {summary.endingSoon} Ending Soon
          </div>
          <div className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-1.5 text-xs font-semibold text-sky-300 tabular-nums">
            {summary.preBooked} Pre-Booked
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={() => setGroupByZone((v) => !v)}
            className="ml-1"
          >
            {groupByZone ? (
              <>
                <LayoutGrid className="h-3.5 w-3.5" />
                Flat Grid
              </>
            ) : (
              <>
                <Layers className="h-3.5 w-3.5" />
                By Zone
              </>
            )}
          </Button>
        </div>
      </div>

      {/* Quick Slot Selector Bar */}
      <div className="rounded-xl border border-zinc-800/90 bg-[#111114] p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium uppercase tracking-wider text-zinc-400 flex items-center gap-1.5 mr-1">
            <Keyboard className="h-3.5 w-3.5" />
            Quick Jump:
          </span>
          {orderedStations.map((station) => {
            const { status } = resolveStationVisualStatus(
              sessionByStation.get(station.id),
              upcomingBookingByStation.get(station.id),
              nowMs
            );
            const dotColor =
              status === 'EMPTY'
                ? 'bg-emerald-400'
                : status === 'ENDING_SOON'
                  ? 'bg-amber-400'
                  : status === 'PRE_BOOKED'
                    ? 'bg-sky-400'
                    : status === 'PAUSED'
                      ? 'bg-amber-300'
                      : 'bg-rose-400';

            return (
              <button
                key={station.id}
                type="button"
                onClick={() => setSelectedStation(station)}
                className={cn(
                  'inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-mono font-semibold tabular-nums transition-colors cursor-pointer',
                  selectedStation?.id === station.id
                    ? 'border-zinc-300 bg-zinc-800 text-white'
                    : 'border-zinc-800 bg-[#09090B] text-zinc-300 hover:border-zinc-700 hover:bg-zinc-900'
                )}
              >
                <span className={cn('h-2 w-2 rounded-full', dotColor)} />
                #{station.slot_number} {station.name}
              </button>
            );
          })}
        </div>

        {isOwnerRole && (
          <Link
            href="/settings"
            className="text-xs text-zinc-400 hover:text-emerald-300 inline-flex items-center gap-1.5"
          >
            <Settings className="h-3.5 w-3.5" />
            Configure Slots
          </Link>
        )}
      </div>

      {/* Empty state if no active stations */}
      {orderedStations.length === 0 ? (
        <div className="rounded-xl border border-dashed border-zinc-800 bg-[#111114] p-12 text-center space-y-3">
          <p className="text-zinc-300 font-medium">No active stations configured.</p>
          {isOwnerRole && (
            <Link href="/settings">
              <Button size="sm">Add Stations in Settings</Button>
            </Link>
          )}
        </div>
      ) : groupByZone ? (
        <div className="space-y-6">
          {ZONE_ORDER.map((zone) => {
            const zoneStations = orderedStations.filter(
              (s) => s.floor_zone === zone
            );
            if (zoneStations.length === 0) return null;

            return (
              <section key={zone} className="space-y-3">
                <div className="flex items-center justify-between border-b border-zinc-800/80 pb-2">
                  <h2 className="text-xs font-bold uppercase tracking-[0.18em] text-zinc-400">
                    {ZONE_TITLES[zone]} ({zoneStations.length})
                  </h2>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {zoneStations.map((station) => {
                    const activeSession = sessionByStation.get(station.id);
                    return (
                      <StationCard
                        key={station.id}
                        station={station}
                        activeSession={activeSession}
                        customer={
                          activeSession
                            ? customersMap.get(activeSession.customer_phone)
                            : undefined
                        }
                        upcomingBooking={upcomingBookingByStation.get(station.id)}
                        foodSubtotal={
                          activeSession
                            ? foodSubtotalBySession.get(activeSession.id) || 0
                            : 0
                        }
                        gamesMap={gamesMap}
                        currencySymbol={settings.currency_symbol}
                        nowMs={nowMs}
                        selected={selectedStation?.id === station.id}
                        onSelect={setSelectedStation}
                      />
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {orderedStations.map((station) => {
            const activeSession = sessionByStation.get(station.id);
            return (
              <StationCard
                key={station.id}
                station={station}
                activeSession={activeSession}
                customer={
                  activeSession
                    ? customersMap.get(activeSession.customer_phone)
                    : undefined
                }
                upcomingBooking={upcomingBookingByStation.get(station.id)}
                foodSubtotal={
                  activeSession
                    ? foodSubtotalBySession.get(activeSession.id) || 0
                    : 0
                }
                gamesMap={gamesMap}
                currencySymbol={settings.currency_symbol}
                nowMs={nowMs}
                selected={selectedStation?.id === station.id}
                onSelect={setSelectedStation}
              />
            );
          })}
        </div>
      )}

      {/* Phase 1 Slide-Over Station Preview Drawer (Full editable SessionDrawer in Phase 2) */}
      {selectedStation && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            onClick={() => setSelectedStation(null)}
          />
          <div className="relative z-10 w-full max-w-md bg-[#0C0C0E] border-l border-zinc-800 h-full flex flex-col justify-between p-6 overflow-y-auto">
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-3 border-b border-zinc-800 pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-lg font-bold text-emerald-400">
                      #{selectedStation.slot_number}
                    </span>
                    <h2 className="text-lg font-bold text-zinc-50">
                      {selectedStation.name}
                    </h2>
                  </div>
                  <p className="text-xs text-zinc-400 mt-1 capitalize">
                    {selectedStation.floor_zone} Zone &bull;{' '}
                    {formatCurrency(
                      selectedStation.hourly_rate,
                      settings.currency_symbol
                    )}
                    /hr
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => setSelectedStation(null)}
                >
                  <X className="h-5 w-5" />
                </Button>
              </div>

              {selectedSession && selectedVisual?.timer && selectedBill ? (
                <div className="space-y-4">
                  <Badge variant="rose">Active Session Synced</Badge>
                  <div className="rounded-xl border border-zinc-800 bg-[#111114] p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-zinc-400 flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5" />
                        Elapsed Time
                      </span>
                      <span className="font-mono text-lg font-bold tabular-nums">
                        {formatDurationClock(selectedVisual.timer.elapsedSeconds)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-zinc-400 flex items-center gap-1.5">
                        <Phone className="h-3.5 w-3.5" />
                        Customer
                      </span>
                      <span className="font-mono text-sm text-zinc-200">
                        {selectedSession.customer_phone}
                      </span>
                    </div>
                    <div className="flex items-center justify-between border-t border-zinc-800 pt-3">
                      <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                        Live Total
                      </span>
                      <span className="font-mono text-xl font-bold tabular-nums text-emerald-300">
                        {formatCurrency(
                          selectedBill.netPayable,
                          settings.currency_symbol
                        )}
                      </span>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 space-y-2">
                  <p className="text-sm font-semibold text-emerald-300 flex items-center gap-2">
                    <Sparkles className="h-4 w-4" />
                    Station Available
                  </p>
                  <p className="text-xs text-zinc-300">
                    Hourly Rate:{' '}
                    <span className="font-mono font-semibold">
                      {formatCurrency(
                        selectedStation.hourly_rate,
                        settings.currency_symbol
                      )}
                      /hr
                    </span>
                    {selectedStation.extra_controller_rate > 0 && (
                      <>
                        {' '}
                        &bull; Extra Controller:{' '}
                        <span className="font-mono font-semibold">
                          {formatCurrency(
                            selectedStation.extra_controller_rate,
                            settings.currency_symbol
                          )}
                          /hr
                        </span>
                      </>
                    )}
                  </p>
                </div>
              )}

              <div className="rounded-lg border border-zinc-800 bg-[#111114] p-4 text-xs text-zinc-400 space-y-1.5">
                <p className="font-semibold text-zinc-200">
                  Phase 1 Live Floor Preview
                </p>
                <p>
                  Full session start, pause/resume, extend time, PS5 game tagging,
                  food orders, and split checkout controls will be unlocked in{' '}
                  <span className="text-emerald-300 font-medium">Phase 2</span>{' '}
                  via <code className="text-zinc-200">SessionDrawer.tsx</code>.
                </p>
              </div>
            </div>

            <Button
              variant="outline"
              className="w-full"
              onClick={() => setSelectedStation(null)}
            >
              Close Drawer (Esc)
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
