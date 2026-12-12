'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import {
  cn,
  formatCurrency,
  formatDurationClock,
  parseLocalDateTime,
  toDateInput,
  toTimeInput,
} from '@/lib/utils';
import {
  computeControllerSeconds,
  computeSessionBill,
  computeSessionTimer,
  happyHourDiscountPercent,
  isHappyHourActive,
  resolveEffectiveHourlyRate,
  resolvePricingSettings,
} from '@/lib/billing';
import { validateDiscountForStaff } from '@/lib/permissions';
import { tierRankLabel } from '@/lib/loyalty';
import { matchCustomerByPhone } from '@/lib/customers';
import {
  enqueue,
  isNetworkError,
} from '@/lib/offline-queue';
import { Button } from '@/components/ui/button';
import { type ReceiptData, buildReceiptMessage } from '@/components/floor/Receipt';
import { buildWhatsAppLink } from '@/lib/whatsapp';
import { Input, Label, Select } from '@/components/ui/input';
import type {
  Booking,
  CafeSettings,
  Customer,
  GameCatalogItem,
  MenuItem,
  PaymentSplit,
  Profile,
  Session,
  SessionControllerEvent,
  SessionFoodOrder,
  SessionGameEvent,
  Station,
} from '@/types/database';

const DURATIONS = [
  { label: '30m', minutes: 30 },
  { label: '1h', minutes: 60 },
  { label: '90m', minutes: 90 },
  { label: '2h', minutes: 120 },
  { label: 'Open', minutes: 0 },
];

const EXTENSIONS = [15, 30, 60];

type View = 'session' | 'food' | 'checkout';

interface SessionDrawerProps {
  station: Station;
  session?: Session;
  customer?: Customer;
  foodOrders: SessionFoodOrder[];
  menuItems: MenuItem[];
  games: GameCatalogItem[];
  gamesMap: Map<string, GameCatalogItem>;
  profile: Profile;
  currencySymbol: string;
  cafeName?: string;
  gstNumber?: string | null;
  gstRate?: number;
  settings: CafeSettings;
  nowMs: number;
  onClose: () => void;
  onChanged: () => void;
  stations?: Station[];
  sessionByStation?: Map<string, Session>;
  customers?: Customer[];
}

export function SessionDrawer({
  station,
  session,
  customer,
  foodOrders,
  menuItems,
  games,
  gamesMap,
  profile,
  currencySymbol,
  cafeName = 'Multiverse',
  gstNumber = null,
  gstRate = 0,
  settings,
  nowMs,
  onClose,
  onChanged,
  stations = [],
  sessionByStation = new Map(),
  customers = [],
}: SessionDrawerProps) {
  const supabase = useMemo(() => createClient(), []);
  const [view, setView] = useState<View>('session');
  const [transferOpen, setTransferOpen] = useState(false);
  const [transferTarget, setTransferTarget] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Start-session form
  const [phone, setPhone] = useState(customer?.phone ?? '');
  const [name, setName] = useState(customer?.name ?? '');
  const [minutes, setMinutes] = useState(60);
  // A customer may already be playing when staff add the session.
  const [lateStart, setLateStart] = useState(false);
  const [lateStartTime, setLateStartTime] = useState('');
  const [gameIds, setGameIds] = useState<string[]>([]);
  const [pads, setPads] = useState(0);
  const [playType, setPlayType] = useState<'single' | 'multi'>('single');
  const [lookupVisits, setLookupVisits] = useState<number | null>(null);
  // Name filled by the phone lookup, so typing a new phone can replace it.
  const autoNameRef = useRef('');

  // Rows added or removed from this drawer render immediately, so the bill never
  // lags behind a write while the parent's realtime refresh is in flight.
  const [addedFood, setAddedFood] = useState<SessionFoodOrder[]>([]);
  const [removedFoodIds, setRemovedFoodIds] = useState<string[]>([]);
  const [gameEvents, setGameEvents] = useState<SessionGameEvent[]>([]);
  const [nowPlayingGameId, setNowPlayingGameId] = useState<string | null>(null);
  // One row per extra player, so each player is billed for their own time.
  const [controllerEvents, setControllerEvents] = useState<SessionControllerEvent[]>([]);

  // Checkout form
  const [discountType, setDiscountType] = useState<'flat' | 'percent'>('percent');
  const [discountValue, setDiscountValue] = useState('');
  const [redeemedFreeMinutes, setRedeemedFreeMinutes] = useState(0);
  const [discountReason, setDiscountReason] = useState('');
  const [paymentMode, setPaymentMode] = useState<PaymentSplit['mode']>('cash');
  const [amountPaidInput, setAmountPaidInput] = useState('');

  const timer = session ? computeSessionTimer(session, nowMs) : null;

  const sessionCustomer = useMemo(() => {
    if (!session) return customer;
    return customers.find((c) => c.phone === session.customer_phone) ?? customer;
  }, [session, customers, customer]);

  const selectedGameRates = gameIds
    .map((gid) => Number(gamesMap.get(gid)?.hourly_rate || 0))
    .filter((r) => r > 0);

  // A running session keeps the rate saved at start. A new session is priced
  // from the admin settings, the station and the chosen titles.
  const liveRate = session
    ? Number(session.hourly_rate_snapshot) || 0
    : resolveEffectiveHourlyRate({
        stationRate: station.hourly_rate,
        titleRates: selectedGameRates,
        extraControllers: pads,
        stationCategory: station.category,
        settings,
      });

  const visibleFoodOrders = useMemo(() => {
    const base = foodOrders.filter((order) => !removedFoodIds.includes(order.id));
    const extra = addedFood.filter(
      (order) =>
        !removedFoodIds.includes(order.id) &&
        !foodOrders.some((existing) => existing.id === order.id)
    );
    return [...base, ...extra];
  }, [foodOrders, addedFood, removedFoodIds]);

  const foodSubtotal = visibleFoodOrders.reduce(
    (sum, order) => sum + Number(order.line_total || 0),
    0
  );

  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from('session_game_events')
        .select('*')
        .eq('session_id', session.id)
        .order('started_at', { ascending: true });
      if (cancelled) return;
      const events = (data ?? []) as SessionGameEvent[];
      setGameEvents(events);
      const open = events.find((e) => !e.ended_at);
      setNowPlayingGameId(open?.game_id ?? null);
    })();
    return () => {
      cancelled = true;
    };
  }, [session, supabase]);

  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from('session_controller_events')
        .select('*')
        .eq('session_id', session.id)
        .order('started_at', { ascending: true });
      if (cancelled) return;
      setControllerEvents((data ?? []) as SessionControllerEvent[]);
    })();
    return () => {
      cancelled = true;
    };
  }, [session, supabase]);


  const discountValueNum = Math.max(0, Number(discountValue) || 0);

  const happyHourActive = isHappyHourActive(settings);
  const happyHourPercent = happyHourDiscountPercent(settings);

  const extraControllerRate = resolvePricingSettings(settings).extra_controller_hourly_rate;
  const canBillControllers = extraControllerRate > 0;

  useEffect(() => {
    if (view !== 'checkout') return;
    if (!happyHourActive) return;
    if (discountValue.trim() !== '') return;
    setDiscountType('percent');
    setDiscountValue(String(happyHourPercent));
    setDiscountReason((prev) => (prev.trim() === '' ? 'Happy Hour' : prev));
  }, [view, happyHourActive, happyHourPercent, discountValue]);

  const activeExtraPlayers =
    controllerEvents.length > 0
      ? controllerEvents.filter((ev) => !ev.ended_at).length
      : Number(session?.extra_controllers ?? 0);

  // Extra players are billed only for the time they were added.
  const liveControllerSeconds = useMemo(() => {
    if (!session) return undefined;
    if (controllerEvents.length === 0) {
      // Sessions from before per-player timing keep the saved count.
      return Number(session.extra_controllers) > 0 ? undefined : 0;
    }
    const endMs =
      session.status === 'paused' && session.paused_at
        ? new Date(session.paused_at).getTime()
        : nowMs;
    return computeControllerSeconds({
      events: controllerEvents,
      sessionStartMs: new Date(session.started_at).getTime(),
      effectiveEndMs: endMs,
      maxSeconds: timer?.elapsedSeconds,
    });
  }, [session, controllerEvents, nowMs, timer?.elapsedSeconds]);

  const previewBill =
    session && timer
      ? computeSessionBill({
          elapsedSeconds: timer.elapsedSeconds,
          hourlyRate: liveRate,
          extraControllers: session.extra_controllers,
          extraControllerRate: session.extra_controller_rate_snapshot,
          controllerSeconds: liveControllerSeconds,
          foodSubtotal,
          discountType,
          discountValue: discountValueNum,
          advancePaid: Number(session.advance_amount ?? 0),
        })
      : null;

  async function run(
    action: () => Promise<void>,
    meta?: { kind: string; payload: unknown }
  ) {
    setBusy(true);
    setError(null);
    try {
      await action();
      onChanged();
    } catch (err) {
      if (meta && isNetworkError(err)) {
        enqueue(meta.kind, meta.payload);
        setError('Action queued — will sync when online.');
      } else {
        setError(err instanceof Error ? err.message : 'Something went wrong.');
      }
    } finally {
      setBusy(false);
    }
  }

  function throwOn(errorObj: { message: string } | null) {
    if (errorObj) throw new Error(errorObj.message);
  }

  async function handleStart(e?: React.FormEvent) {
    if (e) e.preventDefault();
    const cleanPhone = phone.replace(/\D/g, '');
    if (cleanPhone.length < 10) {
      setError('Enter a 10-digit phone number.');
      return;
    }

    const clientSessionId = crypto.randomUUID();

    let lateStartIso: string | null = null;
    if (lateStart) {
      const parsed = parseLocalDateTime(toDateInput(nowMs), lateStartTime);
      if (!parsed) {
        setError('Pick the time the customer started playing.');
        return;
      }
      const lateMs = parsed.getTime();
      if (lateMs > nowMs - 60_000) {
        setError('The late start time must be in the past.');
        return;
      }
      if (lateMs < nowMs - 18 * 3_600_000) {
        setError('A late start can go back at most 18 hours.');
        return;
      }
      lateStartIso = new Date(lateMs).toISOString();
    }

    await run(
      async () => {
      // Two counters could otherwise start two live sessions on one station.
      const { data: liveSessions, error: liveError } = await supabase
        .from('sessions')
        .select('id')
        .eq('station_id', station.id)
        .in('status', ['active', 'paused'])
        .limit(1);
      throwOn(liveError);
      if (liveSessions && liveSessions.length > 0) {
        throw new Error(
          'This station already has a live session. Refresh the floor and try again.'
        );
      }

      const rate = resolveEffectiveHourlyRate({
        stationRate: station.hourly_rate,
        titleRates: selectedGameRates,
        extraControllers: pads,
        stationCategory: station.category,
        settings,
      });

      const { error: customerError } = await supabase.from('customers').upsert(
        { phone: cleanPhone, ...(name.trim() ? { name: name.trim() } : {}) },
        { onConflict: 'phone' }
      );
      throwOn(customerError);

      // Claim the booking for this station, so its advance is deducted from
      // the bill at checkout.
      const startMs = new Date(lateStartIso ?? new Date().toISOString()).getTime();
      const { data: bookingRows } = await supabase
        .from('bookings')
        .select('*')
        .eq('station_id', station.id)
        .in('status', ['confirmed', 'checked_in'])
        .gte('start_time', new Date(startMs - 12 * 3_600_000).toISOString())
        .lte('start_time', new Date(startMs + 2 * 3_600_000).toISOString())
        .order('start_time', { ascending: true });
      const bookingList = (bookingRows ?? []) as Booking[];
      const linkedBooking = bookingList.find((b) => !b.session_id) ?? null;

      const { data: inserted, error: insertError } = await supabase
        .from('sessions')
        .upsert(
          {
            id: clientSessionId,
            station_id: station.id,
          customer_phone: cleanPhone,
          hourly_rate_snapshot: rate,
          extra_controllers: pads,
          // Every player pays the same hourly rate in a multiplayer session.
          extra_controller_rate_snapshot: pads > 0 ? rate : 0,
          game_ids: gameIds,
          status: 'active',
          created_by: profile.id,
          // A late start keeps the earlier start time, so the bill covers the
          // time the customer already played.
          ...(lateStartIso ? { started_at: lateStartIso } : {}),
          ...(linkedBooking
            ? {
                booking_id: linkedBooking.id,
                advance_amount: Math.max(
                  0,
                  Number(linkedBooking.advance_amount ?? 0)
                ),
                advance_mode: linkedBooking.advance_mode ?? null,
              }
            : {}),
        }, { onConflict: 'id' })
        .select('id, started_at')
        .single();
      throwOn(insertError);
      if (!inserted) throw new Error('Session could not be created.');

      if (minutes > 0) {
        // Derive the end time from the server's started_at, never the local clock.
        const expectedEnd = new Date(
          new Date(inserted.started_at).getTime() + minutes * 60_000
        ).toISOString();
        const { error: endError } = await supabase
          .from('sessions')
          .update({ expected_end_at: expectedEnd })
          .eq('id', inserted.id);
        throwOn(endError);
      }

      if (gameIds.length > 0) {
        await supabase.from('session_game_events').insert({
          session_id: inserted.id,
          game_id: gameIds[0],
          title_snapshot: gamesMap.get(gameIds[0])?.title ?? null,
          started_at: inserted.started_at,
          created_by: profile.id,
        });
      }

      if (pads > 0) {
        // One timing row per extra player, starting with the session.
        await supabase.from('session_controller_events').insert(
          Array.from({ length: pads }, () => ({
            session_id: inserted.id,
            started_at: inserted.started_at,
            created_by: profile.id,
          }))
        );
      }

      if (linkedBooking) {
        const { error: bookingLinkError } = await supabase
          .from('bookings')
          .update({ status: 'checked_in', session_id: inserted.id })
          .eq('id', linkedBooking.id);
        if (bookingLinkError) {
          // Advance columns may not exist yet on an older database.
          await supabase
            .from('bookings')
            .update({ status: 'checked_in' })
            .eq('id', linkedBooking.id);
        }
      }

      await supabase.from('audit_logs').insert({
        actor_id: profile.id,
        action: 'session.start',
        entity_table: 'sessions',
        entity_id: inserted.id,
        old_value: null,
        new_value: {
          station_id: station.id,
          customer_phone: cleanPhone,
          minutes,
          game_ids: gameIds,
          hourly_rate: rate,
          late_start: lateStartIso,
          booking_id: linkedBooking?.id ?? null,
          advance_amount: Number(linkedBooking?.advance_amount ?? 0),
        },
      });

      onClose();
    }, {
      kind: 'session.start',
      payload: { sessionId: clientSessionId, phone, name, minutes, gameIds, pads, profileId: profile.id, startedAt: lateStartIso },
    });
  }

  async function handlePause() {
    if (!session) return;
    await run(async () => {
      const { error: pauseError } = await supabase
        .from('sessions')
        .update({ status: 'paused', paused_at: new Date().toISOString() })
        .eq('id', session.id);
      throwOn(pauseError);
      await supabase.from('audit_logs').insert({
        actor_id: profile.id,
        action: 'session.pause',
        entity_table: 'sessions',
        entity_id: session.id,
        old_value: { status: session.status },
        new_value: { status: 'paused' },
      });
    }, { kind: 'session.pause', payload: { sessionId: session.id, profileId: profile.id, pausedAt: new Date().toISOString(), expectedEndAt: session.expected_end_at, totalPausedSeconds: session.total_paused_seconds } });
  }

  async function handleResume() {
    if (!session || !session.paused_at) return;
    await run(async () => {
      const pausedSeconds = Math.max(
        0,
        Math.round((Date.now() - new Date(session.paused_at as string).getTime()) / 1000)
      );
      const expectedEnd = session.expected_end_at
        ? new Date(
            new Date(session.expected_end_at).getTime() + pausedSeconds * 1000
          ).toISOString()
        : null;

      const { error: resumeError } = await supabase
        .from('sessions')
        .update({
          status: 'active',
          paused_at: null,
          total_paused_seconds:
            Number(session.total_paused_seconds) + pausedSeconds,
          expected_end_at: expectedEnd,
        })
        .eq('id', session.id);
      throwOn(resumeError);
      await supabase.from('audit_logs').insert({
        actor_id: profile.id,
        action: 'session.resume',
        entity_table: 'sessions',
        entity_id: session.id,
        old_value: { status: 'paused' },
        new_value: { status: 'active' },
      });
    }, { kind: 'session.resume', payload: { sessionId: session.id, profileId: profile.id, pausedAt: session.paused_at, totalPausedSeconds: session.total_paused_seconds, expectedEndAt: session.expected_end_at } });
  }

  async function handleTransfer() {
    if (!session || !transferTarget) return;
    const target = stations.find((s) => s.id === transferTarget);
    if (!target) return;
    if (sessionByStation.has(target.id)) {
      setError('Target station is occupied.');
      return;
    }
    await run(async () => {
      const { error: transferError } = await supabase
        .from('sessions')
        .update({ station_id: target.id })
        .eq('id', session.id);
      throwOn(transferError);
      await supabase.from('audit_logs').insert({
        actor_id: profile.id,
        action: 'session.transfer',
        entity_table: 'sessions',
        entity_id: session.id,
        old_value: { station_id: station.id },
        new_value: { station_id: target.id, station_name: target.name },
      });
      setTransferOpen(false);
      setTransferTarget('');
      onClose();
    }, { kind: 'session.transfer', payload: { sessionId: session.id, targetId: target.id, targetName: target.name, sourceStationId: station.id, profileId: profile.id } });
  }

  async function handleExtend(addMinutes: number) {
    if (!session) return;
    const isAdminLevel = profile.role === 'owner' || profile.role === 'admin';
    const expired = timer?.isOvertime ?? false;

    // Once the booked time has run out, other roles may grant exactly one
    // extra hour. Anything beyond that needs the owner or an admin.
    if (expired && (session.grace_hour_used ?? false) && !isAdminLevel) {
      setError('Time ended — ask the owner to extend.');
      return;
    }
    if (expired && !(session.grace_hour_used ?? false) && !isAdminLevel && addMinutes !== 60) {
      setError('Only one more hour can be given after time runs out.');
      return;
    }

    await run(async () => {
      const base = session.expected_end_at
        ? new Date(session.expected_end_at).getTime()
        : Date.now();
      const update: Record<string, unknown> = {
        expected_end_at: new Date(base + addMinutes * 60_000).toISOString(),
      };
      // Consume the single grace hour the first time anyone extends after expiry.
      // (Column may not exist yet on older databases; retry without it if so.)
      const wantsGrace = expired && !((session.grace_hour_used ?? false) ?? false);
      if (wantsGrace) update.grace_hour_used = true;

      let { error: extendError } = await supabase
        .from('sessions')
        .update(update)
        .eq('id', session.id);
      if (extendError && /grace_hour_used/i.test(extendError.message)) {
        delete update.grace_hour_used;
        ({ error: extendError } = await supabase
          .from('sessions')
          .update(update)
          .eq('id', session.id));
      }
      throwOn(extendError);
      await supabase.from('audit_logs').insert({
        actor_id: profile.id,
        action: 'session.extend',
        entity_table: 'sessions',
        entity_id: session.id,
        old_value: { expected_end_at: session.expected_end_at },
        new_value: { added_minutes: addMinutes, grace_used: wantsGrace },
      });
    }, { kind: 'session.extend', payload: { sessionId: session.id, addMinutes, expectedEndAt: session.expected_end_at, graceHourUsed: session.grace_hour_used ?? false, isOwner: profile.role === 'owner' || profile.role === 'admin', profileId: profile.id } });
  }

  async function handleAddFood(item: MenuItem) {
    if (!session) return;
    const clientOrderId = crypto.randomUUID();
    await run(async () => {
      const { data: created, error: foodError } = await supabase
        .from('session_food_orders')
        .upsert(
          {
            id: clientOrderId,
            session_id: session.id,
            menu_item_id: item.id,
            item_name_snapshot: item.name,
            qty: 1,
            unit_price_snapshot: item.price,
          },
          { onConflict: 'id' }
        )
        .select('*')
        .single<SessionFoodOrder>();
      throwOn(foodError);
      if (item.stock_qty !== null && item.stock_qty > 0) {
        await supabase
          .from('menu_items')
          .update({ stock_qty: item.stock_qty - 1 })
          .eq('id', item.id);
      }
      if (created) {
        setAddedFood((prev) => [...prev, created]);
        await supabase.from('audit_logs').insert({
          actor_id: profile.id,
          action: 'session.food_add',
          entity_table: 'session_food_orders',
          entity_id: created.id,
          old_value: null,
          new_value: {
            session_id: session.id,
            item: item.name,
            qty: 1,
            unit_price: item.price,
          },
        });
      }
    }, { kind: 'session.food_add', payload: { orderId: clientOrderId, sessionId: session.id, itemId: item.id, itemName: item.name, price: item.price, stockQty: item.stock_qty, profileId: profile.id } });
  }

  async function handleRemoveFood(orderId: string) {
    const order =
      visibleFoodOrders.find((o) => o.id === orderId) ??
      foodOrders.find((o) => o.id === orderId) ??
      addedFood.find((o) => o.id === orderId);
    await run(async () => {
      const { error: removeError } = await supabase
        .from('session_food_orders')
        .delete()
        .eq('id', orderId);
      throwOn(removeError);
      if (order?.menu_item_id) {
        const menuItem = menuItems.find((m) => m.id === order.menu_item_id);
        if (menuItem && menuItem.stock_qty !== null) {
          await supabase
            .from('menu_items')
            .update({ stock_qty: menuItem.stock_qty + 1 })
            .eq('id', menuItem.id);
        }
      }
      await supabase.from('audit_logs').insert({
        actor_id: profile.id,
        action: 'session.food_remove',
        entity_table: 'session_food_orders',
        entity_id: orderId,
        old_value: { id: orderId },
        new_value: null,
      });
      setRemovedFoodIds((prev) => [...prev, orderId]);
    }, { kind: 'session.food_remove', payload: { orderId, menuItemId: order?.menu_item_id ?? null, profileId: profile.id } });
  }

  async function handleAddPlayer() {
    if (!session) return;
    await run(async () => {
      const startedAt = new Date().toISOString();
      const { data, error: insertError } = await supabase
        .from('session_controller_events')
        .insert({
          session_id: session.id,
          started_at: startedAt,
          created_by: profile.id,
        })
        .select('*')
        .single<SessionControllerEvent>();
      throwOn(insertError);

      const nextCount = Number(session.extra_controllers) + 1;
      const firstExtraPlayer = Number(session.extra_controllers) === 0;
      // On the first extra player, switch the whole session to the multiplayer
      // rate so every player pays the same amount. Later players keep it.
      const multiplayerRate = firstExtraPlayer
        ? resolveEffectiveHourlyRate({
            stationRate: station.hourly_rate,
            titleRates: [],
            extraControllers: 1,
            stationCategory: station.category,
            settings,
          })
        : Number(session.hourly_rate_snapshot) || liveRate;
      const { error: countError } = await supabase
        .from('sessions')
        .update({
          extra_controllers: nextCount,
          extra_controller_rate_snapshot: multiplayerRate,
          ...(firstExtraPlayer
            ? { hourly_rate_snapshot: multiplayerRate }
            : {}),
        })
        .eq('id', session.id);
      throwOn(countError);

      if (data) setControllerEvents((prev) => [...prev, data]);
      await supabase.from('audit_logs').insert({
        actor_id: profile.id,
        action: 'session.player_add',
        entity_table: 'sessions',
        entity_id: session.id,
        old_value: {
          extra_controllers: session.extra_controllers,
          hourly_rate_snapshot: session.hourly_rate_snapshot,
          extra_controller_rate_snapshot: session.extra_controller_rate_snapshot,
        },
        new_value: {
          extra_controllers: nextCount,
          hourly_rate_snapshot: firstExtraPlayer
            ? multiplayerRate
            : session.hourly_rate_snapshot,
          extra_controller_rate_snapshot: multiplayerRate,
          started_at: startedAt,
        },
      });
    });
  }

  async function handleRemovePlayer() {
    if (!session) return;
    const open = [...controllerEvents].reverse().find((ev) => !ev.ended_at);
    if (!open) {
      setError('No extra player is playing right now.');
      return;
    }
    await run(async () => {
      const endedAt = new Date().toISOString();
      const { error: endError } = await supabase
        .from('session_controller_events')
        .update({ ended_at: endedAt })
        .eq('id', open.id);
      throwOn(endError);

      const nextCount = Math.max(0, Number(session.extra_controllers) - 1);
      const { error: countError } = await supabase
        .from('sessions')
        .update({ extra_controllers: nextCount })
        .eq('id', session.id);
      throwOn(countError);

      setControllerEvents((prev) =>
        prev.map((ev) => (ev.id === open.id ? { ...ev, ended_at: endedAt } : ev))
      );
      await supabase.from('audit_logs').insert({
        actor_id: profile.id,
        action: 'session.player_remove',
        entity_table: 'sessions',
        entity_id: session.id,
        old_value: { extra_controllers: session.extra_controllers },
        new_value: { extra_controllers: nextCount, ended_at: endedAt },
      });
    });
  }

  async function handleRedeemFreeMinutes() {
    if (!sessionCustomer || sessionCustomer.free_minutes <= 0) return;
    const mins = sessionCustomer.free_minutes;
    const discount = Math.round((mins / 60) * liveRate);
    await run(async () => {
      const { error } = await supabase
        .from('customers')
        .update({ free_minutes: 0 })
        .eq('phone', sessionCustomer.phone);
      throwOn(error);
      setDiscountType('flat');
      setDiscountValue(String(discount));
      setDiscountReason('Loyalty free minutes');
      setRedeemedFreeMinutes(mins);
    });
  }

  async function handleCheckout() {
    if (!session || !timer) return;

    // The booking advance is already collected, so only the balance is left.
    const balanceDue = previewBill?.balanceDue ?? 0;
    const isHappyHourDiscount =
      happyHourActive &&
      discountType === 'percent' &&
      discountValueNum === happyHourPercent;
    if (!isHappyHourDiscount) {
      const discountCheck = validateDiscountForStaff({
        profile,
        discountType,
        discountValue: discountValueNum,
        grossTotal: previewBill?.grossTotal ?? 0,
      });
      if (!discountCheck.allowed) {
        setError(discountCheck.error ?? 'Discount not allowed.');
        return;
      }
    }

    const paidNow =
      paymentMode === 'due'
        ? 0
        : amountPaidInput.trim() === ''
          ? balanceDue
          : Math.max(0, Number(amountPaidInput) || 0);

    if (paidNow > balanceDue) {
      setError('Paid amount cannot exceed the balance after the advance.');
      return;
    }

    await run(async () => {
      const endIso = new Date().toISOString();
      // Close any open per-game event.
      await supabase
        .from('session_game_events')
        .update({ ended_at: endIso })
        .eq('session_id', session.id)
        .is('ended_at', null);
      // Stop the clock for every player still playing.
      await supabase
        .from('session_controller_events')
        .update({ ended_at: endIso })
        .eq('session_id', session.id)
        .is('ended_at', null);
      const closingTimer = computeSessionTimer(
        { ...session, actual_end_at: endIso },
        new Date(endIso).getTime()
      );
      const closingControllerSeconds =
        controllerEvents.length > 0
          ? computeControllerSeconds({
              events: controllerEvents.map((ev) => ({
                started_at: ev.started_at,
                ended_at: ev.ended_at ?? endIso,
              })),
              sessionStartMs: new Date(session.started_at).getTime(),
              effectiveEndMs: new Date(endIso).getTime(),
              maxSeconds: closingTimer.elapsedSeconds,
            })
          : liveControllerSeconds;
      const closing = computeSessionBill({
        elapsedSeconds: closingTimer.elapsedSeconds,
        hourlyRate: liveRate,
        extraControllers: session.extra_controllers,
        extraControllerRate: session.extra_controller_rate_snapshot,
        controllerSeconds: closingControllerSeconds,
        foodSubtotal,
        discountType,
        discountValue: discountValueNum,
        advancePaid: Number(session.advance_amount ?? 0),
      });

      // The advance was collected earlier; count it as income once, here.
      const advanceApplied = closing.advanceAmount;
      const receivedTotal = Math.min(
        closing.netPayable,
        advanceApplied + paidNow
      );
      const splits: PaymentSplit[] = [
        ...(advanceApplied > 0
          ? [
              {
                mode:
                  (session.advance_mode as PaymentSplit['mode']) ?? 'cash',
                amount: advanceApplied,
              },
            ]
          : []),
        ...(paidNow > 0 ? [{ mode: paymentMode, amount: paidNow }] : []),
      ];

      const { error: closeError } = await supabase
        .from('sessions')
        .update({
          status: 'completed',
          actual_end_at: endIso,
          paused_at: null,
          discount_type: discountValueNum > 0 ? discountType : null,
          discount_value: discountValueNum,
          discount_reason: discountReason.trim() || null,
          gaming_subtotal: closing.gamingSubtotal,
          food_subtotal: closing.foodSubtotal,
          final_total: closing.netPayable,
          amount_paid: receivedTotal,
          payment_splits: splits,
          closed_by: profile.id,
        })
        .eq('id', session.id);
      throwOn(closeError);

      const { error: auditError } = await supabase.from('audit_logs').insert({
        actor_id: profile.id,
        action:
          discountValueNum > 0
            ? 'session.checkout_with_discount'
            : 'session.checkout',
        entity_table: 'sessions',
        entity_id: session.id,
        old_value: {
          status: session.status,
          final_total: session.final_total,
          discount_value: session.discount_value,
        },
        new_value: {
          status: 'completed',
          gaming_subtotal: closing.gamingSubtotal,
          food_subtotal: closing.foodSubtotal,
          discount_type: discountValueNum > 0 ? discountType : null,
          discount_value: discountValueNum,
          discount_reason: discountReason.trim() || null,
          final_total: closing.netPayable,
          amount_paid: receivedTotal,
          amount_paid_now: paidNow,
          advance_amount: advanceApplied,
          payment_mode: paymentMode,
        },
      });
      throwOn(auditError);

      // Award loyalty points and occasional free-minute rewards.
      try {
        const { count: completedCount } = await supabase
          .from('sessions')
          .select('id', { count: 'exact', head: true })
          .eq('customer_phone', session.customer_phone)
          .eq('status', 'completed');
        const pointsEarned = Math.floor(closing.netPayable / 10);
        const freeMinutesEarned =
          (completedCount ?? 0) > 0 && (completedCount ?? 0) % 5 === 0 ? 60 : 0;
        const { data: custRow } = await supabase
          .from('customers')
          .select('loyalty_points, free_minutes')
          .eq('phone', session.customer_phone)
          .maybeSingle<{ loyalty_points: number; free_minutes: number }>();
        const newPoints = (custRow?.loyalty_points ?? 0) + pointsEarned;
        const newFree = (custRow?.free_minutes ?? 0) + freeMinutesEarned;
        const tier =
          newPoints >= 2000 ? 'gold' : newPoints >= 500 ? 'silver' : 'bronze';
        await supabase
          .from('customers')
          .update({
            loyalty_points: newPoints,
            free_minutes: newFree,
            loyalty_tier: tier,
          })
          .eq('phone', session.customer_phone);
      } catch {
        // Loyalty update is best-effort; never fail checkout.
      }

      const { data: customerRow } = await supabase
        .from('customers')
        .select('public_token')
        .eq('phone', session.customer_phone)
        .maybeSingle<{ public_token: string }>();
      const historyUrl = customerRow?.public_token
        ? `${window.location.origin}/r/${customerRow.public_token}`
        : null;

      const gamesList = (session.game_ids ?? [])
        .map((gid) => gamesMap.get(gid)?.title)
        .filter(Boolean) as string[];
      const receiptData: ReceiptData = {
        sessionId: session.id,
        customerPhone: session.customer_phone,
        cafeName,
        stationName: station.name,
        slotNumber: station.slot_number,
        customerName: customer?.name ?? null,
        games: gamesList,
        startedAt: session.started_at,
        endedAt: endIso,
        durationSeconds: closingTimer.elapsedSeconds,
        hourlyRate: liveRate,
        gamingCharge: closing.gamingCharge,
        controllerCharge: closing.controllerCharge,
        // Count every player who joined, even if they were later removed.
        extraControllers:
          controllerEvents.length > 0
            ? controllerEvents.length
            : session.extra_controllers,
        extraControllerRate: session.extra_controller_rate_snapshot,
        foodItems: visibleFoodOrders.map((o) => ({
          name: o.item_name_snapshot,
          qty: o.qty,
          price: Number(o.unit_price_snapshot),
        })),
        foodSubtotal: closing.foodSubtotal,
        discountType: discountValueNum > 0 ? discountType : null,
        discountValue: discountValueNum,
        discountReason: discountReason.trim() || null,
        grossTotal: closing.grossTotal,
        netPayable: closing.netPayable,
        advancePaid: closing.advanceAmount,
        advanceMode: session.advance_mode ?? null,
        amountPaid: paidNow,
        paymentMode,
        closedBy: profile.full_name,
        currencySymbol,
        gstNumber,
        gstRate: gstRate ?? 0,
        historyUrl,
      };
      const message = buildReceiptMessage({
        ...receiptData,
        historyUrl: receiptData.historyUrl?.startsWith('/')
          ? `${window.location.origin}${receiptData.historyUrl}`
          : receiptData.historyUrl,
      });
      const link = buildWhatsAppLink(receiptData.customerPhone, message);
      try {
        const res = await fetch('/api/whatsapp/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ phone: receiptData.customerPhone, message }),
        });
        const result = (await res.json().catch(() => ({}))) as {
          sent?: boolean;
          fallback?: boolean;
          error?: string;
        };
        if (!result.sent) {
          window.open(link, '_blank', 'noopener,noreferrer');
        }
      } catch {
        window.open(link, '_blank', 'noopener,noreferrer');
      }
      onClose();
    }, {
      kind: 'session.checkout',
      payload: {
        sessionId: session.id,
        discountType,
        discountValue,
        discountReason,
        paymentMode,
        amountPaidInput,
        profileId: profile.id,
        profileName: profile.full_name,
        stationName: station.name,
        slotNumber: station.slot_number,
        customerPhone: session.customer_phone,
        gameIds: session.game_ids,
        startedAt: session.started_at,
        extraControllers: session.extra_controllers,
        extraControllerRate: session.extra_controller_rate_snapshot,
        hourlyRate: liveRate,
        foodSubtotal,
      },
    });
  }

  async function switchNowPlaying(gameId: string | null) {
    if (!session) return;
    try {
      // Close any currently open event.
      const openEvent = gameEvents.find((e) => !e.ended_at);
      if (openEvent) {
        await supabase
          .from('session_game_events')
          .update({ ended_at: new Date().toISOString() })
          .eq('id', openEvent.id);
      }
      if (gameId) {
        const title = gamesMap.get(gameId)?.title ?? null;
        const { data } = await supabase
          .from('session_game_events')
          .insert({
            session_id: session.id,
            game_id: gameId,
            title_snapshot: title,
            started_at: new Date().toISOString(),
            created_by: profile.id,
          })
          .select('*')
          .single();
        if (data) {
          setGameEvents((prev) => [...prev, data as SessionGameEvent]);
        }
      }
      setNowPlayingGameId(gameId);
      // Refresh events list.
      const { data: refreshed } = await supabase
        .from('session_game_events')
        .select('*')
        .eq('session_id', session.id)
        .order('started_at', { ascending: true });
      if (refreshed) setGameEvents(refreshed as SessionGameEvent[]);
    } catch (err) {
      if (isNetworkError(err)) {
        enqueue('session.switch_game', { sessionId: session.id, gameId, profileId: profile.id });
        setError('Action queued — will sync when online.');
      } else {
        setError(err instanceof Error ? err.message : 'Could not switch game.');
      }
    }
  }

  async function handleChangeGame(gameId: string | null) {
    if (!session) return;
    // Allow switching to any catalog game, even if it was not chosen at start.
    // The new game is added to the session's game list so the receipt and
    // history reflect it.
    try {
      const openEvent = gameEvents.find((e) => !e.ended_at);
      if (openEvent) {
        await supabase
          .from('session_game_events')
          .update({ ended_at: new Date().toISOString() })
          .eq('id', openEvent.id);
      }
      if (gameId && !(session.game_ids ?? []).includes(gameId)) {
        const nextGameIds = [...(session.game_ids ?? []), gameId];
        const { error: updateError } = await supabase
          .from('sessions')
          .update({ game_ids: nextGameIds })
          .eq('id', session.id);
        throwOn(updateError);
        session.game_ids = nextGameIds;
        onChanged();
      }
      if (gameId) {
        const title = gamesMap.get(gameId)?.title ?? null;
        const { data } = await supabase
          .from('session_game_events')
          .insert({
            session_id: session.id,
            game_id: gameId,
            title_snapshot: title,
            started_at: new Date().toISOString(),
            created_by: profile.id,
          })
          .select('*')
          .single();
        if (data) {
          setGameEvents((prev) => [...prev, data as SessionGameEvent]);
        }
      }
      setNowPlayingGameId(gameId);
      const { data: refreshed } = await supabase
        .from('session_game_events')
        .select('*')
        .eq('session_id', session.id)
        .order('started_at', { ascending: true });
      if (refreshed) setGameEvents(refreshed as SessionGameEvent[]);
    } catch (err) {
      if (isNetworkError(err)) {
        enqueue('session.switch_game', { sessionId: session.id, gameId, profileId: profile.id });
        setError('Action queued — will sync when online.');
      } else {
        setError(err instanceof Error ? err.message : 'Could not change game.');
      }
    }
  }

  const activeGames = (session?.game_ids ?? [])
    .map((gid) => gamesMap.get(gid))
    .filter((g): g is GameCatalogItem => Boolean(g));

  // A full phone number wins. A partly typed number (2+ digits) matches when
  // only one customer starts with those digits.
  const matchedCustomer = useMemo(
    () => matchCustomerByPhone(customers, phone),
    [customers, phone]
  );
  const typedDigits = phone.replace(/\D/g, '');
  const resolvedPhone =
    matchedCustomer?.phone ?? (typedDigits.length === 10 ? typedDigits : '');

  // Show the visit history of the matched customer.
  useEffect(() => {
    if (!resolvedPhone) {
      setLookupVisits(null);
      return;
    }
    let cancelled = false;
    supabase
      .from('sessions')
      .select('id', { count: 'exact', head: true })
      .eq('customer_phone', resolvedPhone)
      .eq('status', 'completed')
      .then(({ count }) => {
        if (!cancelled) setLookupVisits(count ?? 0);
      });
    return () => {
      cancelled = true;
    };
  }, [resolvedPhone, supabase]);

  return (
    <>
      <div className="fixed inset-0 z-50 flex justify-end">
      <div className="fixed inset-0 bg-black/70" onClick={onClose} />
      <div className="relative z-10 w-full max-w-md bg-[#0b0b0d] border-l border-[#1e1e22] h-full flex flex-col p-6 overflow-y-auto">
        <div className="flex items-start justify-between gap-3 border-b border-[#1e1e22] pb-4">
          <div className="min-w-0">
            <p className="font-mono text-[11px] text-zinc-500 tabular-nums">
              #{String(station.slot_number).padStart(2, '0')}
            </p>
            <h2 className="text-base font-medium text-zinc-100 truncate">
              {station.name}
            </h2>
            <p className="text-[11px] text-zinc-500 mt-1 tabular-nums">
              {station.floor_zone === 'left' ? 'Left wall' : 'Right wall'}{' '}
              &middot; {formatCurrency(liveRate, currencySymbol)}/hr
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-xs text-zinc-500 hover:text-zinc-200 cursor-pointer shrink-0"
          >
            Close
          </button>
        </div>

        {error && (
          <p className="mt-4 rounded-md border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-300">
            {error}
          </p>
        )}

        {!session ? (
          <form onSubmit={handleStart} className="mt-5 space-y-5">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="phone">Phone</Label>
                <Input
                  id="phone"
                  inputMode="numeric"
                  placeholder="10 digits"
                  value={phone}
                  onChange={(e) => {
                    const next = e.target.value;
                    setPhone(next);
                    const known = matchCustomerByPhone(customers, next);
                    if (
                      known?.name &&
                      (name.trim() === '' || name === autoNameRef.current)
                    ) {
                      setName(known.name);
                      autoNameRef.current = known.name;
                    }
                  }}
                  className="font-mono tabular-nums"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="name">Name</Label>
                <Input
                  id="name"
                  placeholder="Optional"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
            </div>

            {matchedCustomer?.name && lookupVisits === null && (
              <p className="text-[11px] text-zinc-400">
                Known customer · {matchedCustomer.name}
              </p>
            )}

            {lookupVisits !== null && lookupVisits > 0 && (
              <p className="text-[11px] text-emerald-300">
                Returning customer · {tierRankLabel(lookupVisits)}
              </p>
            )}

            {matchedCustomer && (matchedCustomer.free_minutes ?? 0) > 0 && (
              <p className="text-[11px] text-amber-300">
                {matchedCustomer.free_minutes} free minutes available
              </p>
            )}

            <div className="space-y-2">
              <Label>Duration</Label>
              <div className="flex flex-wrap gap-1.5">
                {DURATIONS.map((d) => (
                  <button
                    key={d.label}
                    type="button"
                    onClick={() => setMinutes(d.minutes)}
                    className={cn(
                      'rounded-md border px-2.5 py-1 text-[11px] font-mono tabular-nums transition-colors cursor-pointer',
                      minutes === d.minutes
                        ? 'border-[#5a5a63] text-zinc-100'
                        : 'border-[#1e1e22] text-zinc-500 hover:text-zinc-200'
                    )}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <Label>Late start</Label>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const next = !lateStart;
                    setLateStart(next);
                    if (next && !lateStartTime) {
                      setLateStartTime(toTimeInput(nowMs - 30 * 60_000));
                    }
                  }}
                  className={cn(
                    'rounded-md border px-2.5 py-1 text-[11px] transition-colors cursor-pointer',
                    lateStart
                      ? 'border-[#5a5a63] text-zinc-100'
                      : 'border-[#1e1e22] text-zinc-500 hover:text-zinc-200'
                  )}
                >
                  {lateStart ? 'Late start on' : 'Customer already playing'}
                </button>
                <Input
                  type="time"
                  value={lateStartTime}
                  onChange={(e) => setLateStartTime(e.target.value)}
                  disabled={!lateStart}
                  className="w-28 font-mono tabular-nums"
                />
              </div>
              <p className="text-[10px] text-zinc-600">
                Staff forgot the booking? Set the time the customer started. The
                bill counts from that time.
              </p>
            </div>

            {canBillControllers && (
              <div className="space-y-2">
                <Label>Playing type</Label>
                <div className="grid grid-cols-2 gap-1.5">
                  {[
                    { key: 'single' as const, label: 'Single player', hint: '1 player' },
                    { key: 'multi' as const, label: 'Multiplayer', hint: '2+ players' },
                  ].map((option) => (
                    <button
                      key={option.key}
                      type="button"
                      onClick={() => {
                        setPlayType(option.key);
                        setPads(option.key === 'multi' ? Math.max(1, pads) : 0);
                      }}
                      className={cn(
                        'rounded-md border px-2.5 py-1.5 text-left text-[11px] transition-colors cursor-pointer',
                        playType === option.key
                          ? 'border-[#5a5a63] text-zinc-100'
                          : 'border-[#1e1e22] text-zinc-500 hover:text-zinc-200'
                      )}
                    >
                      <span className="block">{option.label}</span>
                      <span className="block text-[10px] text-zinc-600">
                        {option.hint}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {games.length > 0 && (
              <div className="space-y-2">
                <Label>Game</Label>
                <div className="flex flex-wrap gap-1.5">
                  {games
                    .filter((g) => g.is_active)
                    .map((game) => {
                      const active = gameIds.includes(game.id);
                      return (
                        <button
                          key={game.id}
                          type="button"
                          onClick={() =>
                            setGameIds((prev) =>
                              prev.includes(game.id) ? [] : [game.id]
                            )
                          }
                          className={cn(
                            'rounded-md border px-2.5 py-1 text-[11px] transition-colors cursor-pointer',
                            active
                              ? 'border-[#5a5a63] text-zinc-100'
                              : 'border-[#1e1e22] text-zinc-500 hover:text-zinc-200'
                          )}
                        >
                          {game.title}
                          {playType === 'single' &&
                            Number(game.hourly_rate) > Number(station.hourly_rate) && (
                            <span className="ml-1 text-[10px] text-zinc-600 tabular-nums">
                              {formatCurrency(Number(game.hourly_rate), currencySymbol)}/hr
                            </span>
                          )}
                        </button>
                      );
                    })}
                </div>
              </div>
            )}

            {canBillControllers && playType === 'multi' && (
              <div className="space-y-2">
                <Label>Players ({pads + 1})</Label>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setPads((p) => Math.max(1, p - 1))}
                  >
                    &minus;
                  </Button>
                  <span className="w-8 text-center font-mono text-sm tabular-nums text-zinc-100">
                    {pads + 1}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setPads((p) => Math.min(4, p + 1))}
                  >
                    +
                  </Button>
                  <span className="text-[11px] text-zinc-500 tabular-nums">
                    {formatCurrency(liveRate, currencySymbol)}/hr each
                  </span>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between text-[11px] text-zinc-500">
              <span>Rate</span>
              <span className="font-mono tabular-nums text-zinc-300">
                {formatCurrency(liveRate, currencySymbol)}/hr
              </span>
            </div>

            <Button type="submit" className="w-full" disabled={busy}>
              {busy ? 'Starting…' : 'Start session'}
            </Button>
          </form>
        ) : (
          <div className="mt-5 space-y-5">
            <div className="rounded-lg border border-[#1e1e22] bg-[#0e0e10] p-4">
              <div className="flex items-end justify-between gap-3">
                <div>
                  <p className="text-[10px] uppercase tracking-[0.14em] text-zinc-500">
                    {timer?.isPaused
                      ? 'Paused'
                      : timer?.isOvertime
                        ? 'Overtime'
                        : 'Remaining'}
                  </p>
                  <p
                    className={cn(
                      'font-mono text-3xl leading-none tabular-nums tracking-tight',
                      timer?.isPaused
                        ? 'text-amber-200'
                        : timer?.isOvertime
                          ? 'text-rose-300'
                          : 'text-zinc-50'
                    )}
                  >
                    {timer?.isPaused
                      ? formatDurationClock(timer.elapsedSeconds)
                      : timer?.remainingSeconds !== null && timer
                        ? formatDurationClock(timer.remainingSeconds)
                        : formatDurationClock(timer?.elapsedSeconds ?? 0)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[10px] uppercase tracking-[0.14em] text-zinc-500">
                    Bill
                  </p>
                  <p className="font-mono text-xl tabular-nums text-zinc-100">
                    {formatCurrency(
                      computeSessionBill({
                        elapsedSeconds: timer?.elapsedSeconds ?? 0,
                        hourlyRate: liveRate,
                        extraControllers: session.extra_controllers,
                        extraControllerRate:
                          session.extra_controller_rate_snapshot,
                        controllerSeconds: liveControllerSeconds,
                        foodSubtotal,
                        advancePaid: Number(session.advance_amount ?? 0),
                      }).balanceDue,
                      currencySymbol
                    )}
                  </p>
                </div>
              </div>
              <p className="mt-3 text-[11px] text-zinc-500">
                <span className="font-mono text-zinc-400">
                  {session.customer_phone}
                </span>
                {customer?.name ? ` · ${customer.name}` : ''}
                {activeGames.length > 0
                  ? ` · ${activeGames.map((g) => g.title).join(', ')}`
                  : ''}
              </p>
            </div>

            <div className="flex gap-1.5">
              {(
                [
                  ['session', 'Session'],
                  [
                    'food',
                    `Food${visibleFoodOrders.length ? ` (${visibleFoodOrders.length})` : ''}`,
                  ],
                  ['checkout', 'Checkout'],
                ] as [View, string][]
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setView(key)}
                  className={cn(
                    'flex-1 rounded-md border px-2 py-1.5 text-[11px] transition-colors cursor-pointer',
                    view === key
                      ? 'border-[#5a5a63] text-zinc-100'
                      : 'border-[#1e1e22] text-zinc-500 hover:text-zinc-200'
                  )}
                >
                  {label}
                </button>
              ))}
            </div>

            {view === 'session' && (
              <div className="space-y-4">
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="flex-1"
                    disabled={busy}
                    onClick={session.status === 'paused' ? () => handleResume() : () => handlePause()}
                  >
                    {session.status === 'paused' ? 'Resume' : 'Pause'}
                  </Button>
                  {stations.length > 0 && (
                    <Button
                      type="button"
                      variant="outline"
                      className="flex-1"
                      disabled={busy}
                      onClick={() => setTransferOpen((v) => !v)}
                    >
                      Transfer
                    </Button>
                  )}
                </div>

                {canBillControllers && (
                  <div className="space-y-2 border-t border-[#1e1e22] pt-4">
                    <Label>Players</Label>
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-zinc-400">
                        {1 + activeExtraPlayers} playing
                        <span className="text-zinc-600">
                          {' '}
                          · {formatCurrency(extraControllerRate, currencySymbol)}/hr per
                          extra player
                        </span>
                      </span>
                      <div className="flex gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busy || activeExtraPlayers >= 4}
                          onClick={() => handleAddPlayer()}
                        >
                          {activeExtraPlayers === 0
                            ? 'Switch to multiplayer'
                            : '+ Add player'}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busy || activeExtraPlayers === 0}
                          onClick={() => handleRemovePlayer()}
                        >
                          Remove
                        </Button>
                      </div>
                    </div>
                    {controllerEvents.length > 0 && (
                      <ul className="space-y-1">
                        {controllerEvents.map((ev, index) => {
                          const start = new Date(ev.started_at).getTime();
                          const end = ev.ended_at
                            ? new Date(ev.ended_at).getTime()
                            : nowMs;
                          const dur = Math.max(0, Math.floor((end - start) / 1000));
                          return (
                            <li
                              key={ev.id}
                              className="flex items-center justify-between gap-2 text-[11px]"
                            >
                              <span className="flex items-center gap-2 text-zinc-300">
                                <span
                                  className={cn(
                                    'h-1.5 w-1.5 rounded-full',
                                    !ev.ended_at ? 'bg-emerald-400' : 'bg-zinc-600'
                                  )}
                                />
                                Player {index + 2}
                                {!ev.ended_at && (
                                  <span className="text-[10px] text-emerald-300">
                                    (playing)
                                  </span>
                                )}
                              </span>
                              <span className="font-mono tabular-nums text-zinc-500">
                                {formatDurationClock(dur)}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                    <p className="text-[10px] text-zinc-600">
                      Each extra player is billed from the time they join until you
                      remove them.
                    </p>
                  </div>
                )}

                {transferOpen && (
                  <div className="space-y-2 border border-[#1e1e22] rounded-md p-3">
                    <Label>Move to station</Label>
                    <Select
                      value={transferTarget}
                      onChange={(e) => setTransferTarget(e.target.value)}
                    >
                      <option value="">Select…</option>
                      {stations
                        .filter((s) => s.id !== station.id && !sessionByStation.has(s.id))
                        .map((s) => (
                          <option key={s.id} value={s.id}>
                            #{String(s.slot_number).padStart(2, '0')} {s.name}
                          </option>
                        ))}
                    </Select>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        size="sm"
                        disabled={busy || !transferTarget}
                        onClick={() => handleTransfer()}
                      >
                        {busy ? 'Moving…' : 'Confirm transfer'}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setTransferOpen(false);
                          setTransferTarget('');
                        }}
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                )}

                {games.length > 0 && (
                  <div className="space-y-2 border-t border-[#1e1e22] pt-4">
                    <Label>Game</Label>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] text-zinc-400">Now playing</span>
                      <select
                        className="flex-1 rounded-md border border-[#2a2a30] bg-[#0e0e10] px-2 py-1 text-[11px] text-zinc-100"
                        value={nowPlayingGameId ?? ''}
                        onChange={(e) =>
                          handleChangeGame(e.target.value || null)
                        }
                      >
                        <option value="">— none —</option>
                        {games
                          .filter((g) => g.is_active)
                          .map((g) => (
                            <option key={g.id} value={g.id}>
                              {g.title}
                            </option>
                          ))}
                      </select>
                    </div>
                    {gameEvents.length > 0 && (
                      <ul className="space-y-1.5">
                        {gameEvents.map((ev) => {
                          const start = new Date(ev.started_at).getTime();
                          const end = ev.ended_at
                            ? new Date(ev.ended_at).getTime()
                            : nowMs;
                          const dur = Math.max(0, Math.floor((end - start) / 1000));
                          return (
                            <li
                              key={ev.id}
                              className="flex items-center justify-between gap-2 text-[11px]"
                            >
                              <span className="flex items-center gap-2 truncate text-zinc-200">
                                <span
                                  className={cn(
                                    'h-1.5 w-1.5 rounded-full',
                                    !ev.ended_at ? 'bg-emerald-400' : 'bg-zinc-600'
                                  )}
                                />
                                {ev.title_snapshot || 'Unknown game'}
                                {!ev.ended_at && (
                                  <span className="text-[10px] text-emerald-300">
                                    (now)
                                  </span>
                                )}
                              </span>
                              <span className="font-mono tabular-nums text-zinc-500">
                                {formatDurationClock(dur)}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                    <p className="text-[10px] text-zinc-600">
                      Total played: {formatDurationClock(timer?.elapsedSeconds ?? 0)}
                    </p>
                  </div>
                )}

                <div className="space-y-2">
                  <Label>Extend</Label>
                  {(() => {
                    const expired = timer?.isOvertime ?? false;
                    const graceAvailable = expired && !(session.grace_hour_used ?? false);
                    const graceUsed = expired && (session.grace_hour_used ?? false);
                    const isAdminLevel =
                      profile.role === 'owner' || profile.role === 'admin';

                    if (graceUsed && !isAdminLevel) {
                      return (
                        <p className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
                          Time ended — ask the owner to extend.
                        </p>
                      );
                    }

                    const allowed =
                      !expired || graceAvailable
                        ? graceAvailable
                          ? [60]
                          : EXTENSIONS
                        : EXTENSIONS;

                    return (
                      <>
                        {graceAvailable && (
                          <p className="text-[10px] text-amber-300">
                            Time ended — one extra hour available (once).
                          </p>
                        )}
                        <div className="flex gap-2">
                          {allowed.map((mins) => (
                            <Button
                              key={mins}
                              type="button"
                              variant="outline"
                              size="sm"
                              className="flex-1 tabular-nums"
                              disabled={busy}
                              onClick={() => handleExtend(mins)}
                            >
                              +{mins}m
                            </Button>
                          ))}
                        </div>
                      </>
                    );
                  })()}
                </div>

                <div className="space-y-1.5 border-t border-[#1e1e22] pt-4 text-[11px]">
                  <div className="flex justify-between">
                    <span className="text-zinc-500">Rate</span>
                    <span className="font-mono tabular-nums text-zinc-300">
                      {formatCurrency(liveRate, currencySymbol)}/hr
                    </span>
                  </div>
                  {previewBill && previewBill.controllerCharge > 0 && (
                    <div className="flex justify-between">
                      <span className="text-zinc-500">Extra players</span>
                      <span className="font-mono tabular-nums text-zinc-300">
                        {formatCurrency(previewBill.controllerCharge, currencySymbol)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span className="text-zinc-500">Food</span>
                    <span className="font-mono tabular-nums text-zinc-300">
                      {formatCurrency(foodSubtotal, currencySymbol)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-500">Ends</span>
                    <span className="font-mono tabular-nums text-zinc-300">
                      {session.expected_end_at
                        ? new Date(session.expected_end_at).toLocaleTimeString('en-IN', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : 'Open'}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {view === 'food' && (
              <div className="space-y-4">
                {visibleFoodOrders.length > 0 && (
                  <div className="space-y-2">
                    {visibleFoodOrders.map((order) => (
                      <div
                        key={order.id}
                        className="flex items-center justify-between gap-2 border-b border-[#1e1e22] pb-2 text-[12px]"
                      >
                        <span className="truncate text-zinc-200">
                          {order.item_name_snapshot}
                          {order.qty > 1 && (
                            <span className="ml-1 text-zinc-500 tabular-nums">
                              &times;{order.qty}
                            </span>
                          )}
                        </span>
                        <span className="flex items-center gap-3">
                          <span className="font-mono text-[11px] tabular-nums text-zinc-400">
                            {formatCurrency(Number(order.line_total), currencySymbol)}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveFood(order.id)}
                            className="text-[10px] text-zinc-600 hover:text-rose-300 cursor-pointer"
                            disabled={busy}
                          >
                            remove
                          </button>
                        </span>
                      </div>
                    ))}
                    <div className="flex justify-between pt-1 text-[12px]">
                      <span className="text-zinc-500">Food total</span>
                      <span className="font-mono tabular-nums text-zinc-100">
                        {formatCurrency(foodSubtotal, currencySymbol)}
                      </span>
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  <Label>Add item</Label>
                  {menuItems.filter((item) => item.is_active).length === 0 ? (
                    <p className="text-[11px] text-zinc-600">
                      No active menu items. Add them in Settings &rarr; Menu.
                    </p>
                  ) : (
                    <div className="grid grid-cols-2 gap-1.5">
                      {menuItems
                        .filter((item) => item.is_active)
                        .map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            disabled={busy}
                            onClick={() => handleAddFood(item)}
                            className="flex items-center justify-between gap-2 rounded-md border border-[#1e1e22] px-2.5 py-1.5 text-left text-[11px] text-zinc-300 transition-colors hover:border-[#34343a] hover:text-zinc-100 cursor-pointer disabled:opacity-50"
                          >
                            <span className="truncate">{item.name}</span>
                            <span className="font-mono tabular-nums text-zinc-500">
                              {formatCurrency(Number(item.price), currencySymbol)}
                            </span>
                          </button>
                        ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {view === 'checkout' && previewBill && (
              <div className="space-y-4">
                <div className="space-y-1.5 text-[12px]">
                  <div className="flex justify-between">
                    <span className="text-zinc-500">Gaming</span>
                    <span className="font-mono tabular-nums text-zinc-300">
                      {formatCurrency(previewBill.gamingSubtotal, currencySymbol)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-500">Food</span>
                    <span className="font-mono tabular-nums text-zinc-300">
                      {formatCurrency(previewBill.foodSubtotal, currencySymbol)}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-[#1e1e22] pt-1.5">
                    <span className="text-zinc-500">Gross</span>
                    <span className="font-mono tabular-nums text-zinc-200">
                      {formatCurrency(previewBill.grossTotal, currencySymbol)}
                    </span>
                  </div>
                </div>

                {happyHourActive && (
                  <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
                    Happy hour active · {happyHourPercent}% off applied.
                  </div>
                )}

                {sessionCustomer && sessionCustomer.free_minutes > 0 && (
                  <div className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-200 flex items-center justify-between gap-2">
                    <span>
                      {sessionCustomer.free_minutes} free minutes available
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={handleRedeemFreeMinutes}
                      disabled={busy}
                    >
                      Redeem
                    </Button>
                  </div>
                )}
                {redeemedFreeMinutes > 0 && (
                  <p className="text-[10px] text-emerald-300">
                    Redeemed {redeemedFreeMinutes} free minutes.
                  </p>
                )}

                <div className="space-y-2">
                  <Label>Discount</Label>
                  <div className="flex gap-2">
                    <Select
                      value={discountType}
                      onChange={(e) =>
                        setDiscountType(e.target.value as 'flat' | 'percent')
                      }
                      className="w-28"
                    >
                      <option value="percent">%</option>
                      <option value="flat">Flat</option>
                    </Select>
                    <Input
                      inputMode="decimal"
                      placeholder="0"
                      value={discountValue}
                      onChange={(e) => setDiscountValue(e.target.value)}
                      className="font-mono tabular-nums"
                    />
                  </div>
                  <Input
                    placeholder="Reason (logged to audit trail)"
                    value={discountReason}
                    onChange={(e) => setDiscountReason(e.target.value)}
                  />
                  <p className="text-[10px] text-zinc-600">
                    {profile.role === 'owner' || profile.role === 'admin'
                      ? 'Owner / admin: uncapped.'
                      : `Cap ${Number(profile.max_discount_percent)}% · logged to audit trail.`}
                  </p>
                </div>

                <div className="space-y-2">
                  <Label>Payment</Label>
                  <div className="flex gap-2">
                    <Select
                      value={paymentMode}
                      onChange={(e) =>
                        setPaymentMode(e.target.value as PaymentSplit['mode'])
                      }
                      className="w-28"
                    >
                      <option value="cash">Cash</option>
                      <option value="upi">UPI</option>
                      <option value="card">Card</option>
                      <option value="due">Due</option>
                    </Select>
                    <Input
                      inputMode="decimal"
                      placeholder={String(previewBill.balanceDue)}
                      value={amountPaidInput}
                      onChange={(e) => setAmountPaidInput(e.target.value)}
                      disabled={paymentMode === 'due'}
                      className="font-mono tabular-nums"
                    />
                  </div>
                </div>

                {previewBill.advanceAmount > 0 && (
                  <div className="flex justify-between text-[12px]">
                    <span className="text-zinc-500">
                      Advance paid{session.advance_mode ? ` (${session.advance_mode})` : ''}
                    </span>
                    <span className="font-mono tabular-nums text-emerald-300">
                      -{formatCurrency(previewBill.advanceAmount, currencySymbol)}
                    </span>
                  </div>
                )}

                <div className="flex justify-between border-t border-[#1e1e22] pt-3">
                  <span className="text-sm text-zinc-400">
                    {previewBill.advanceAmount > 0 ? 'Balance to collect' : 'Payable'}
                  </span>
                  <span className="font-mono text-xl tabular-nums text-zinc-50">
                    {formatCurrency(previewBill.balanceDue, currencySymbol)}
                  </span>
                </div>

                <Button
                  type="button"
                  className="w-full"
                  disabled={busy}
                  onClick={() => handleCheckout()}
                >
                  {busy ? 'Closing…' : 'Close session & collect'}
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
    </>
  );
}
