'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import { drainQueue, pendingCount } from '@/lib/offline-queue';
import '@/lib/offline-sync';
import { cn } from '@/lib/utils';
import { resolveStationVisualStatus } from '@/lib/billing';
import { StationCard } from '@/components/floor/StationCard';
import { SessionDrawer } from '@/components/floor/SessionDrawer';
import type {
  Booking,
  CafeSettings,
  Customer,
  FloorZone,
  GameCatalogItem,
  MenuItem,
  Profile,
  Session,
  SessionFoodOrder,
  Station,
  StationCategory,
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
  initialMenuItems: MenuItem[];
  profile: Profile;
  /** Server clock at render time, so the first client render matches the HTML. */
  initialNowMs: number;
}

// Right wall runs near → far: the two PS5s sit by the entrance and the two
// simulators are at the end of the room. The left wall holds the PS5 and the
// RC play area.
const WALL_ORDER: Record<StationCategory, number> = {
  ps5: 0,
  other: 1,
  rc_zone: 2,
  driving_sim: 3,
};

function byWallPosition(a: Station, b: Station): number {
  return (
    WALL_ORDER[a.category] - WALL_ORDER[b.category] ||
    a.grid_order - b.grid_order
  );
}

const OTHER_ZONE_TITLES: Record<FloorZone, string> = {
  left: 'Left wall',
  center: 'Center',
  right: 'Right wall',
  front: 'Front',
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
  initialMenuItems,
  profile,
  initialNowMs,
}: FloorGridProps) {
  const [settings, setSettings] = useState<CafeSettings>(initialSettings);
  const [stations, setStations] = useState<Station[]>(initialStations);
  const [sessions, setSessions] = useState<Session[]>(initialSessions);
  const [foodOrders, setFoodOrders] =
    useState<SessionFoodOrder[]>(initialFoodOrders);
  const [bookings, setBookings] = useState<Booking[]>(initialBookings);
  const [games, setGames] = useState<GameCatalogItem[]>(initialGames);
  const [customers, setCustomers] = useState<Customer[]>(initialCustomers);
  const [menuItems, setMenuItems] = useState<MenuItem[]>(initialMenuItems);
  // Refetch handle for writes made from the drawer. The realtime channel stays
  // subscribed for other devices; re-subscribing here would drop events fired
  // while the new channel was still connecting.
  const refreshFloorRef = useRef<() => void>(() => {});

  const [groupByZone, setGroupByZone] = useState(true);
  const [selectedStation, setSelectedStation] = useState<Station | null>(null);
  const [nowMs, setNowMs] = useState<number>(initialNowMs);
  const online = useOnlineStatus();
  const [pending, setPending] = useState<number>(() => pendingCount());

  useEffect(() => {
    const id = setInterval(() => setPending(pendingCount()), 2000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (online && pendingCount() > 0) {
      drainQueue().then(() => {
        setPending(pendingCount());
        refreshFloorRef.current();
      });
    }
  }, [online]);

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
        { data: nextMenu },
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
        supabase.from('menu_items').select('*').returns<MenuItem[]>(),
        supabase.from('cafe_settings').select('*').eq('id', 1).single<CafeSettings>(),
      ]);

      if (nextStations) setStations(nextStations);
      if (nextSessions) setSessions(nextSessions);
      if (nextFood) setFoodOrders(nextFood);
      if (nextBookings) setBookings(nextBookings);
      if (nextGames) setGames(nextGames);
      if (nextCustomers) setCustomers(nextCustomers);
      if (nextMenu) setMenuItems(nextMenu);
      if (nextSettings) setSettings(nextSettings);
    }

    refreshFloorRef.current = refreshFloorData;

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
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'menu_items' },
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

  // Quick-jump chips follow slot numbers, not floor position.
  const slotOrderedStations = useMemo(
    () =>
      [...stations]
        .filter((s) => s.is_active)
        .sort((a, b) => a.slot_number - b.slot_number),
    [stations]
  );

  const leftWall = useMemo(
    () =>
      orderedStations
        .filter((s) => s.floor_zone === 'left')
        .sort(byWallPosition),
    [orderedStations]
  );
  const rightWall = useMemo(
    () =>
      orderedStations
        .filter((s) => s.floor_zone === 'right')
        .sort(byWallPosition),
    [orderedStations]
  );
  const otherStations = useMemo(
    () =>
      orderedStations.filter(
        (s) => s.floor_zone !== 'left' && s.floor_zone !== 'right'
      ),
    [orderedStations]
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
  const renderStation = (station: Station) => {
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
  };

  return (
    <div className="space-y-6">
      {(!online || pending > 0) && (
        <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200 flex items-center justify-between gap-3">
          <span>
            {!online ? 'Offline — actions will sync when online.' : 'Syncing queued actions…'}
            {pending > 0 ? ` (${pending} pending)` : ''}
          </span>
          {online && pending > 0 && (
            <button
              type="button"
              onClick={() =>
                drainQueue().then(() => {
                  setPending(pendingCount());
                  refreshFloorRef.current();
                })
              }
              className="text-amber-100 underline cursor-pointer"
            >
              Sync now
            </button>
          )}
        </div>
      )}
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1">
          <h1 className="text-lg font-medium tracking-tight text-zinc-100">
            Floor
          </h1>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-zinc-500">
            <span>
              <span className="tabular-nums text-zinc-300">{summary.empty}</span>{' '}
              open
            </span>
            <span>
              <span className="tabular-nums text-zinc-300">
                {summary.occupied}
              </span>{' '}
              in use
            </span>
            <span>
              <span className="tabular-nums text-zinc-300">
                {summary.endingSoon}
              </span>{' '}
              ending
            </span>
            <span>
              <span className="tabular-nums text-zinc-300">
                {summary.preBooked}
              </span>{' '}
              booked
            </span>
            <span className="tabular-nums">
              {summary.total} stations &middot; {settings.cafe_name}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3 text-[11px]">
          <button
            type="button"
            onClick={() => setGroupByZone((v) => !v)}
            className="text-zinc-500 hover:text-zinc-200 transition-colors cursor-pointer"
          >
            {groupByZone ? 'List view' : 'Room view'}
          </button>
          {isOwnerRole && (
            <Link
              href="/settings"
              className="text-zinc-500 hover:text-zinc-200 transition-colors"
            >
              Slots
            </Link>
          )}
        </div>
      </div>

      {/* Slot index */}
      <div className="flex flex-wrap items-center gap-1.5">
        {slotOrderedStations.map((station) => {
          const { status } = resolveStationVisualStatus(
            sessionByStation.get(station.id),
            upcomingBookingByStation.get(station.id),
            nowMs
          );
          const dot =
            status === 'EMPTY'
              ? 'bg-emerald-400'
              : status === 'ENDING_SOON' || status === 'PAUSED'
                ? 'bg-amber-400'
                : status === 'PRE_BOOKED'
                  ? 'bg-sky-400'
                  : 'bg-rose-400';

          return (
            <button
              key={station.id}
              type="button"
              onClick={() => setSelectedStation(station)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-md border border-[#1e1e22] px-2 py-1 text-[11px] font-mono tabular-nums text-zinc-400 transition-colors hover:border-[#34343a] hover:text-zinc-100 cursor-pointer',
                selectedStation?.id === station.id &&
                  'border-[#5a5a63] text-zinc-100'
              )}
              title={`${station.name} — press ${station.slot_number}`}
            >
              <span className={cn('h-1.5 w-1.5 rounded-full', dot)} />
              {station.slot_number}
            </button>
          );
        })}
      </div>

      {/* Empty state */}
      {orderedStations.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[#1e1e22] p-12 text-center">
          <p className="text-sm text-zinc-400">No active stations configured.</p>
          {isOwnerRole && (
            <Link
              href="/settings"
              className="mt-2 inline-block text-xs text-zinc-500 hover:text-zinc-200"
            >
              Add stations in settings
            </Link>
          )}
        </div>
      ) : groupByZone ? (
        /* Room view: left wall on the left, right wall on the right */
        <div className="rounded-xl border border-[#1e1e22] bg-[#0b0b0d] p-4 lg:p-6">
          <div className="grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
            <section className="space-y-3">
              <div className="flex items-baseline justify-between border-b border-[#1e1e22] pb-2">
                <h2 className="text-[10px] uppercase tracking-[0.18em] text-zinc-500">
                  Left wall
                </h2>
                <span className="font-mono text-[10px] text-zinc-600 tabular-nums">
                  {leftWall.length}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {leftWall.map(renderStation)}
              </div>
            </section>

            <section className="space-y-3 xl:border-l xl:border-[#1e1e22] xl:pl-6">
              <div className="flex items-baseline justify-between border-b border-[#1e1e22] pb-2">
                <h2 className="text-[10px] uppercase tracking-[0.18em] text-zinc-500">
                  Right wall
                </h2>
                <span className="font-mono text-[10px] text-zinc-600 tabular-nums">
                  {rightWall.length}
                </span>
              </div>
              <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
                {rightWall.map(renderStation)}
              </div>
              <p className="text-[10px] text-zinc-600">
                Far end of the room &rarr;
              </p>
            </section>
          </div>

          {otherStations.length > 0 && (
            <section className="mt-6 space-y-3 border-t border-[#1e1e22] pt-4">
              <h2 className="text-[10px] uppercase tracking-[0.18em] text-zinc-500">
                {OTHER_ZONE_TITLES.center} / {OTHER_ZONE_TITLES.front}
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
                {otherStations.map(renderStation)}
              </div>
            </section>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
          {orderedStations.map(renderStation)}
        </div>
      )}

      {selectedStation && (
        <SessionDrawer
          station={selectedStation}
          session={selectedSession}
          customer={
            selectedSession
              ? customersMap.get(selectedSession.customer_phone)
              : undefined
          }
          foodOrders={
            selectedSession
              ? foodOrders.filter((o) => o.session_id === selectedSession.id)
              : []
          }
          menuItems={menuItems}
          games={games}
          gamesMap={gamesMap}
          profile={profile}
          currencySymbol={settings.currency_symbol}
          cafeName={settings.cafe_name}
          settings={settings}
          customers={customers}
          gstNumber={settings.gst_number}
          gstRate={settings.gst_rate}
          nowMs={nowMs}
          onClose={() => setSelectedStation(null)}
          onChanged={() => refreshFloorRef.current()}
          stations={stations}
          sessionByStation={sessionByStation}
        />
      )}
    </div>
  );
}
