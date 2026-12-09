'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { cn, formatDurationClock } from '@/lib/utils';
import { resolveStationVisualStatus } from '@/lib/billing';
import { SessionDrawer } from '@/components/floor/SessionDrawer';
import type {
  Booking,
  CafeSettings,
  Customer,
  GameCatalogItem,
  MenuItem,
  Profile,
  Session,
  SessionFoodOrder,
  Station,
} from '@/types/database';

interface FloorMapProps {
  initialSettings: CafeSettings;
  initialStations: Station[];
  initialSessions: Session[];
  initialFoodOrders: SessionFoodOrder[];
  initialBookings: Booking[];
  initialGames: GameCatalogItem[];
  initialCustomers: Customer[];
  initialMenuItems: MenuItem[];
  profile: Profile;
  initialNowMs: number;
}

const STATUS_STYLES = {
  EMPTY: { dot: 'bg-emerald-400', text: 'text-emerald-300', label: 'Available', ring: 'border-emerald-500/40' },
  OCCUPIED: { dot: 'bg-rose-400', text: 'text-rose-300', label: 'Occupied', ring: 'border-rose-500/40' },
  ENDING_SOON: { dot: 'bg-amber-400 animate-ending-soon', text: 'text-amber-300', label: 'Ending soon', ring: 'border-amber-500/40' },
  PRE_BOOKED: { dot: 'bg-sky-400', text: 'text-sky-300', label: 'Pre-booked', ring: 'border-sky-500/40' },
  PAUSED: { dot: 'bg-amber-300', text: 'text-amber-200', label: 'Paused', ring: 'border-amber-500/40' },
  MAINTENANCE: { dot: 'bg-zinc-500', text: 'text-zinc-400', label: 'Maintenance', ring: 'border-zinc-500/40' },
};

interface MapSlot {
  key: string;
  kind: 'station' | 'zone' | 'door';
  match?: (s: Station) => boolean;
  label?: string;
  style: React.CSSProperties;
}

const MAP_SLOTS: MapSlot[] = [
  { key: 'door', kind: 'door', style: { top: '1%', left: '44%', width: '12%', height: '7%' } },
  { key: 'ps5-tl', kind: 'station', match: (s) => /left/i.test(s.name) || s.slot_number === 5, style: { top: '9%', left: '5%', width: '20%', height: '15%' } },
  { key: 'sim1', kind: 'station', match: (s) => /simulator\s*1/i.test(s.name) || s.slot_number === 1, style: { top: '8%', right: '5%', width: '18%', height: '15%' } },
  { key: 'sim2', kind: 'station', match: (s) => /simulator\s*2/i.test(s.name) || s.slot_number === 2, style: { top: '27%', right: '5%', width: '18%', height: '15%' } },
  { key: 'ps5-mr', kind: 'station', match: (s) => /right\s*1/i.test(s.name) || s.slot_number === 3, style: { top: '46%', right: '5%', width: '20%', height: '15%' } },
  { key: 'ps5-br', kind: 'station', match: (s) => /right\s*2/i.test(s.name) || s.slot_number === 4, style: { top: '66%', right: '5%', width: '20%', height: '15%' } },
  { key: 'rc', kind: 'station', match: (s) => s.category === 'rc_zone' || /rc/i.test(s.name), style: { top: '50%', left: '5%', width: '36%', height: '36%' } },
  { key: 'kitchen', kind: 'zone', label: 'Kitchen', style: { bottom: '5%', left: '5%', width: '16%', height: '13%' } },
  { key: 'counter', kind: 'zone', label: 'Reception', style: { bottom: '4%', left: '40%', width: '34%', height: '14%' } },
];

export function FloorMap({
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
}: FloorMapProps) {
  const [settings, setSettings] = useState<CafeSettings>(initialSettings);
  const [stations, setStations] = useState<Station[]>(initialStations);
  const [sessions, setSessions] = useState<Session[]>(initialSessions);
  const [foodOrders, setFoodOrders] = useState<SessionFoodOrder[]>(initialFoodOrders);
  const [bookings, setBookings] = useState<Booking[]>(initialBookings);
  const [games, setGames] = useState<GameCatalogItem[]>(initialGames);
  const [customers, setCustomers] = useState<Customer[]>(initialCustomers);
  const [menuItems, setMenuItems] = useState<MenuItem[]>(initialMenuItems);
  const refreshFloorRef = useRef<() => void>(() => {});
  const [selectedStation, setSelectedStation] = useState<Station | null>(null);
  const [nowMs, setNowMs] = useState<number>(initialNowMs);

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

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
        supabase.from('stations').select('*').eq('is_active', true).order('grid_order', { ascending: true }).order('slot_number', { ascending: true }).returns<Station[]>(),
        supabase.from('sessions').select('*').in('status', ['active', 'paused']).returns<Session[]>(),
        supabase.from('session_food_orders').select('*').returns<SessionFoodOrder[]>(),
        supabase.from('bookings').select('*').eq('status', 'confirmed').returns<Booking[]>(),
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
      .channel('live-floor-map-sync')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'stations' }, () => refreshFloorData())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'sessions' }, () => refreshFloorData())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'session_food_orders' }, () => refreshFloorData())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bookings' }, () => refreshFloorData())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'games_catalog' }, () => refreshFloorData())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'cafe_settings' }, () => refreshFloorData())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'menu_items' }, () => refreshFloorData())
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, []);

  const sessionByStation = useMemo(() => {
    const map = new Map<string, Session>();
    for (const s of sessions) {
      if (s.status === 'active' || s.status === 'paused') map.set(s.station_id, s);
    }
    return map;
  }, [sessions]);

  const upcomingBookingByStation = useMemo(() => {
    const map = new Map<string, Booking>();
    const sorted = [...bookings].filter((b) => b.status === 'confirmed').sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime());
    for (const b of sorted) {
      if (!map.has(b.station_id)) map.set(b.station_id, b);
    }
    return map;
  }, [bookings]);

  const gamesMap = useMemo(() => new Map(games.map((g) => [g.id, g])), [games]);
  const customersMap = useMemo(() => new Map(customers.map((c) => [c.phone, c])), [customers]);

  const selectedSession = selectedStation ? sessionByStation.get(selectedStation.id) : undefined;

  // Resolve station for a map slot.
  const stationForSlot = (slot: MapSlot): Station | undefined => {
    if (slot.kind !== 'station' || !slot.match) return undefined;
    return stations.find(slot.match);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-lg font-medium tracking-tight text-zinc-100">Floor Map</h1>
          <p className="text-[11px] text-zinc-500 mt-1">Live top-down view of the room.</p>
        </div>
        <div className="flex items-center gap-3 text-[11px] text-zinc-500">
          <span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />Available</span>
          <span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-rose-400" />Occupied</span>
          <span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-amber-400" />Ending/Paused</span>
          <span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-sky-400" />Pre-booked</span>
        </div>
      </div>

      {/* Map canvas */}
      <div className="rounded-2xl border border-[#2a2a30] bg-gradient-to-b from-[#0f0f13] to-[#07070a] p-4 lg:p-6 shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]">
        <div
          className="relative w-full overflow-hidden rounded-xl border border-[#1f1f26]"
          style={{
            aspectRatio: '4 / 3',
            backgroundImage:
              'linear-gradient(rgba(255,255,255,0.025) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.025) 1px, transparent 1px)',
            backgroundSize: '5% 6.66%',
            backgroundColor: '#09090c',
          }}
        >
          {/* Room outline */}
          <div className="absolute inset-0 rounded-xl border border-[#2a2a32] bg-gradient-to-br from-[#0c0c10] via-[#09090c] to-[#06060a]" />
          {/* Vignette */}
          <div className="pointer-events-none absolute inset-0 rounded-xl" style={{ background: 'radial-gradient(ellipse at center, transparent 40%, rgba(0,0,0,0.35) 100%)' }} />

          {MAP_SLOTS.map((slot) => {
            if (slot.kind === 'door') {
              return (
                <div
                  key={slot.key}
                  className="absolute flex flex-col items-center justify-center rounded-md border border-[#3a3a44] bg-gradient-to-b from-[#1a1a20] to-[#101014] text-[9px] uppercase tracking-[0.2em] text-zinc-400 shadow-lg"
                  style={slot.style}
                >
                  <span className="h-3 w-6 rounded-sm border border-[#5a5a66] bg-[#2a2a32]" />
                  <span className="mt-1">Entrance</span>
                </div>
              );
            }
            if (slot.kind === 'zone') {
              const isKitchen = slot.key === 'kitchen';
              return (
                <div
                  key={slot.key}
                  className={cn(
                    'absolute flex flex-col items-center justify-center gap-1 rounded-xl border border-dashed text-[11px] text-zinc-400',
                    isKitchen
                      ? 'border-amber-500/30 bg-amber-500/5'
                      : 'border-sky-500/30 bg-sky-500/5'
                  )}
                  style={slot.style}
                >
                  <span className="text-[10px] uppercase tracking-[0.16em] text-zinc-500">
                    {slot.label}
                  </span>
                  <span className="text-[9px] text-zinc-600">
                    {isKitchen ? 'counter attached' : 'front desk'}
                  </span>
                </div>
              );
            }
            const station = stationForSlot(slot);
            if (!station) return null;
            const activeSession = sessionByStation.get(station.id);
            const upcomingBooking = upcomingBookingByStation.get(station.id);
            const { status, timer } = resolveStationVisualStatus(activeSession, upcomingBooking, nowMs, station.is_maintenance);
            const style = STATUS_STYLES[status];
            const activeGameTitles = activeSession?.game_ids?.map((gid) => gamesMap.get(gid)?.title).filter(Boolean) ?? [];
            const progress = activeSession && timer && activeSession.expected_end_at
              ? Math.min(100, Math.max(0, (timer.elapsedSeconds / Math.max(1, (new Date(activeSession.expected_end_at).getTime() - new Date(activeSession.started_at).getTime()) / 1000)) * 100))
              : 0;

            return (
              <button
                key={slot.key}
                type="button"
                disabled={station.is_maintenance}
                onClick={() => {
                  if (station.is_maintenance) return;
                  setSelectedStation(station);
                }}
                className={cn(
                  'absolute flex flex-col justify-between gap-1.5 rounded-xl border bg-gradient-to-b from-[#14141a] to-[#0d0d12] p-2.5 text-left transition-all duration-200 cursor-pointer overflow-hidden backdrop-blur-sm hover:-translate-y-0.5 hover:shadow-xl',
                  style.ring,
                  selectedStation?.id === station.id && 'border-[#8a8a96] shadow-[0_0_0_1px_#8a8a96,0_8px_24px_rgba(0,0,0,0.5)]'
                )}
                style={{ ...slot.style, boxShadow: '0 4px 16px rgba(0,0,0,0.4)' }}
              >
                {/* accent line */}
                <span className={cn('absolute top-0 left-0 right-0 h-[2px]', style.dot.replace('animate-ending-soon', ''))} />
                <div className="flex items-center justify-between gap-1">
                  <span className="font-mono text-[9px] text-zinc-500 tabular-nums">
                    #{String(station.slot_number).padStart(2, '0')}
                  </span>
                  <span className={cn('flex items-center gap-1 text-[9px] uppercase tracking-[0.12em] font-medium', style.text)}>
                    <span className={cn('h-1.5 w-1.5 rounded-full shadow-[0_0_6px_currentColor]', style.dot)} />
                    {style.label}
                  </span>
                </div>
                <p className="text-[12px] font-semibold text-zinc-100 truncate tracking-tight">{station.name}</p>
                {activeSession && timer ? (
                  <>
                    <p className={cn('font-mono text-lg leading-none tabular-nums tracking-tight drop-shadow', status === 'PAUSED' ? 'text-amber-200' : status === 'ENDING_SOON' ? 'text-amber-300' : 'text-zinc-50')}>
                      {timer.remainingSeconds !== null ? formatDurationClock(timer.remainingSeconds) : formatDurationClock(timer.elapsedSeconds)}
                    </p>
                    <p className="text-[9px] text-zinc-400 truncate">
                      {activeGameTitles.length > 0 ? activeGameTitles.join(', ') : 'No game'}
                    </p>
                    <div className="h-1.5 w-full rounded-full bg-[#1a1a22] overflow-hidden">
                      <div
                        className={cn('h-full rounded-full transition-all', status === 'ENDING_SOON' ? 'bg-amber-400' : status === 'PAUSED' ? 'bg-amber-300' : 'bg-rose-400')}
                        style={{ width: `${progress}%` }}
                      />
                    </div>
                  </>
                ) : status === 'PRE_BOOKED' && upcomingBooking ? (
                  <p className="text-[9px] text-sky-300/90 tabular-nums">
                    Arrives {new Date(upcomingBooking.start_time).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                  </p>
                ) : (
                  <p className="text-[9px] text-emerald-300/90 font-medium">Available</p>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {selectedStation && (
        <SessionDrawer
          station={selectedStation}
          session={selectedSession}
          customer={selectedSession ? customersMap.get(selectedSession.customer_phone) : undefined}
          foodOrders={selectedSession ? foodOrders.filter((o) => o.session_id === selectedSession.id) : []}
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

