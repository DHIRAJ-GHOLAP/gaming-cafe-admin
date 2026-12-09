'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { cn, formatCurrency, formatDurationClock } from '@/lib/utils';
import {
  computeSessionBill,
  computeSessionTimer,
  resolveEffectiveHourlyRate,
} from '@/lib/billing';
import { validateDiscountForStaff } from '@/lib/permissions';
import {
  enqueue,
  isNetworkError,
  registerProcessor,
  unregisterProcessor,
} from '@/lib/offline-queue';
import { Button } from '@/components/ui/button';
import { Receipt, type ReceiptData } from '@/components/floor/Receipt';
import { Input, Label, Select } from '@/components/ui/input';
import type {
  Customer,
  GameCatalogItem,
  MenuItem,
  PaymentSplit,
  Profile,
  Session,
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
  nowMs: number;
  onClose: () => void;
  onChanged: () => void;
  stations?: Station[];
  sessionByStation?: Map<string, Session>;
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
  nowMs,
  onClose,
  onChanged,
  stations = [],
  sessionByStation = new Map(),
}: SessionDrawerProps) {
  const supabase = useMemo(() => createClient(), []);
  const [view, setView] = useState<View>('session');
  const [transferOpen, setTransferOpen] = useState(false);
  const [transferTarget, setTransferTarget] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);

  // Start-session form
  const [phone, setPhone] = useState(customer?.phone ?? '');
  const [name, setName] = useState(customer?.name ?? '');
  const [minutes, setMinutes] = useState(60);
  const [gameIds, setGameIds] = useState<string[]>([]);
  const [pads, setPads] = useState(0);

  // Rows added or removed from this drawer render immediately, so the bill never
  // lags behind a write while the parent's realtime refresh is in flight.
  const [addedFood, setAddedFood] = useState<SessionFoodOrder[]>([]);
  const [removedFoodIds, setRemovedFoodIds] = useState<string[]>([]);
  const [gameEvents, setGameEvents] = useState<SessionGameEvent[]>([]);
  const [nowPlayingGameId, setNowPlayingGameId] = useState<string | null>(null);

  // Checkout form
  const [discountType, setDiscountType] = useState<'flat' | 'percent'>('percent');
  const [discountValue, setDiscountValue] = useState('');
  const [discountReason, setDiscountReason] = useState('');
  const [paymentMode, setPaymentMode] = useState<PaymentSplit['mode']>('cash');
  const [amountPaidInput, setAmountPaidInput] = useState('');

  const timer = session ? computeSessionTimer(session, nowMs) : null;

  const activeGameRates = (session?.game_ids ?? [])
    .map((gid) => Number(gamesMap.get(gid)?.hourly_rate || 0))
    .filter((r) => r > 0);

  const selectedGameRates = gameIds
    .map((gid) => Number(gamesMap.get(gid)?.hourly_rate || 0))
    .filter((r) => r > 0);

  const liveRate = session
    ? resolveEffectiveHourlyRate(session.hourly_rate_snapshot, activeGameRates)
    : resolveEffectiveHourlyRate(station.hourly_rate, selectedGameRates);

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

  // Register offline-queue processors for this drawer's actions.
  useEffect(() => {
    if (!session) return;
    const kinds = [
      'session.pause',
      'session.resume',
      'session.extend',
      'session.transfer',
      'session.food_add',
      'session.food_remove',
      'session.checkout',
      'session.switch_game',
      'session.start',
    ];
    const runReplay = async (kind: string, payload: Record<string, unknown>) => {
      replayingRef.current = true;
      try {
        if (kind === 'session.start') await handleStart(undefined, payload);
        else if (kind === 'session.pause') await handlePause();
        else if (kind === 'session.resume') await handleResume();
        else if (kind === 'session.extend') await handleExtend(payload?.addMinutes as number, payload);
        else if (kind === 'session.transfer') await handleTransfer(payload);
        else if (kind === 'session.food_add') await handleAddFood({} as MenuItem, payload);
        else if (kind === 'session.food_remove') await handleRemoveFood(payload?.orderId as string, payload);
        else if (kind === 'session.checkout') await handleCheckout(payload);
        else if (kind === 'session.switch_game') await switchNowPlaying(payload?.gameId as string | null, payload);
      } finally {
        replayingRef.current = false;
      }
    };
    for (const k of kinds) {
      registerProcessor(k, async (action) => {
        await runReplay(k, action.payload as Record<string, unknown>);
      });
    }
    return () => {
      for (const k of kinds) unregisterProcessor(k);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, station, profile, supabase]);

  const discountValueNum = Math.max(0, Number(discountValue) || 0);

  const previewBill =
    session && timer
      ? computeSessionBill({
          elapsedSeconds: timer.elapsedSeconds,
          hourlyRate: liveRate,
          extraControllers: session.extra_controllers,
          extraControllerRate: session.extra_controller_rate_snapshot,
          foodSubtotal,
          discountType,
          discountValue: discountValueNum,
        })
      : null;

  const replayingRef = useRef(false);
  async function run(
    action: () => Promise<void>,
    meta?: { kind: string; payload: unknown }
  ) {
    const replay = replayingRef.current;
    setBusy(true);
    setError(null);
    try {
      await action();
      onChanged();
    } catch (err) {
      if (!replay && meta && isNetworkError(err)) {
        enqueue(meta.kind, meta.payload);
        setError('Action queued — will sync when online.');
      } else {
        setError(err instanceof Error ? err.message : 'Something went wrong.');
      }
      if (replay) throw err;
    } finally {
      setBusy(false);
    }
  }

  function throwOn(errorObj: { message: string } | null) {
    if (errorObj) throw new Error(errorObj.message);
  }

  async function handleStart(e?: React.FormEvent, payload?: Record<string, unknown>) {
    if (e) e.preventDefault();
    const pPhone = (payload?.phone ?? phone) as string;
    const pName = (payload?.name ?? name) as string;
    const pMinutes = (payload?.minutes ?? minutes) as number;
    const pGameIds = (payload?.gameIds ?? gameIds) as string[];
    const pPads = (payload?.pads ?? pads) as number;
    const cleanPhone = String(pPhone).replace(/\D/g, '');
    if (cleanPhone.length < 10) {
      setError('Enter a 10-digit phone number.');
      return;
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

      const selectedRates = pGameIds
        .map((gid: string) => Number(gamesMap.get(gid)?.hourly_rate || 0))
        .filter((r: number) => r > 0);
      const rate = resolveEffectiveHourlyRate(station.hourly_rate, selectedRates);

      const { error: customerError } = await supabase.from('customers').upsert(
        { phone: cleanPhone, ...(String(pName).trim() ? { name: String(pName).trim() } : {}) },
        { onConflict: 'phone' }
      );
      throwOn(customerError);

      const { data: inserted, error: insertError } = await supabase
        .from('sessions')
        .insert({
          station_id: station.id,
          customer_phone: cleanPhone,
          hourly_rate_snapshot: rate,
          extra_controllers: pPads,
          extra_controller_rate_snapshot:
            pPads > 0 ? Number(station.extra_controller_rate) || 0 : 0,
          game_ids: pGameIds,
          status: 'active',
          created_by: profile.id,
        })
        .select('id, started_at')
        .single();
      throwOn(insertError);
      if (!inserted) throw new Error('Session could not be created.');

      if (pMinutes > 0) {
        // Derive the end time from the server's started_at, never the local clock.
        const expectedEnd = new Date(
          new Date(inserted.started_at).getTime() + pMinutes * 60_000
        ).toISOString();
        const { error: endError } = await supabase
          .from('sessions')
          .update({ expected_end_at: expectedEnd })
          .eq('id', inserted.id);
        throwOn(endError);
      }

      if (pGameIds.length > 0) {
        await supabase.from('session_game_events').insert({
          session_id: inserted.id,
          game_id: pGameIds[0],
          title_snapshot: gamesMap.get(pGameIds[0])?.title ?? null,
          started_at: inserted.started_at,
          created_by: profile.id,
        });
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
          minutes: pMinutes,
          game_ids: pGameIds,
          hourly_rate: rate,
        },
      });

      onClose();
    }, {
      kind: 'session.start',
      payload: { phone: pPhone, name: pName, minutes: pMinutes, gameIds: pGameIds, pads: pPads },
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
    }, { kind: 'session.pause', payload: {} });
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
    }, { kind: 'session.resume', payload: {} });
  }

  async function handleTransfer(payload?: Record<string, unknown>) {
    const targetId = (payload?.targetId ?? transferTarget) as string;
    if (!session || !targetId) return;
    const target = stations.find((s) => s.id === targetId);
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
    }, { kind: 'session.transfer', payload: { targetId: target.id } });
  }

  async function handleExtend(addMinutes?: number, payload?: Record<string, unknown>) {
    const mins = (payload?.addMinutes ?? addMinutes) as number | undefined;
    if (!session || mins === undefined) return;
    const resolvedMinutes = mins;
    const isOwner = profile.role === 'owner';
    const expired = timer?.isOvertime ?? false;

    // Once the booked time has run out, a non-owner may grant exactly one
    // extra hour. Anything beyond that needs the owner.
    if (expired && (session.grace_hour_used ?? false) && !isOwner) {
      setError('Time ended — ask the owner to extend.');
      return;
    }
    if (expired && !(session.grace_hour_used ?? false) && !isOwner && resolvedMinutes !== 60) {
      setError('Only one more hour can be given after time runs out.');
      return;
    }

    await run(async () => {
      const base = session.expected_end_at
        ? new Date(session.expected_end_at).getTime()
        : Date.now();
      const update: Record<string, unknown> = {
        expected_end_at: new Date(base + resolvedMinutes * 60_000).toISOString(),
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
        new_value: { added_minutes: resolvedMinutes, grace_used: wantsGrace },
      });
    }, { kind: 'session.extend', payload: { addMinutes: resolvedMinutes } });
  }

  async function handleAddFood(item: MenuItem, payload?: Record<string, unknown>) {
    const resolvedItem =
      payload?.itemId
        ? (menuItems.find((m) => m.id === String(payload.itemId)) ?? item)
        : item;
    const itemToUse = resolvedItem ?? item;
    if (!session || !itemToUse) return;
    await run(async () => {
      const { data: created, error: foodError } = await supabase
        .from('session_food_orders')
        .insert({
          session_id: session.id,
          menu_item_id: itemToUse.id,
          item_name_snapshot: itemToUse.name,
          qty: 1,
          unit_price_snapshot: itemToUse.price,
        })
        .select('*')
        .single<SessionFoodOrder>();
      throwOn(foodError);
      if (itemToUse.stock_qty !== null && itemToUse.stock_qty > 0) {
        await supabase
          .from('menu_items')
          .update({ stock_qty: itemToUse.stock_qty - 1 })
          .eq('id', itemToUse.id);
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
            item: itemToUse.name,
            qty: 1,
            unit_price: itemToUse.price,
          },
        });
      }
    }, { kind: 'session.food_add', payload: { itemId: itemToUse.id } });
  }

  async function handleRemoveFood(orderId: string, payload?: Record<string, unknown>) {
    const id = String(payload?.orderId ?? orderId);
    if (!id) return;
    orderId = id;
    await run(async () => {
      const order =
        visibleFoodOrders.find((o) => o.id === orderId) ??
        foodOrders.find((o) => o.id === orderId) ??
        addedFood.find((o) => o.id === orderId);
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
    }, { kind: 'session.food_remove', payload: { orderId } });
  }

  async function handleCheckout(payload?: Record<string, unknown>) {
    if (!session || !timer) return;
    const pDiscountType = (payload?.discountType ?? discountType) as 'flat' | 'percent';
    const pDiscountValue = payload?.discountValue ?? discountValue;
    const pDiscountReason = (payload?.discountReason ?? discountReason) as string;
    const pPaymentMode = (payload?.paymentMode ?? paymentMode) as PaymentSplit['mode'];
    const pAmountPaidInput = payload?.amountPaidInput ?? amountPaidInput;
    const pDiscountValueNum = Math.max(0, Number(pDiscountValue) || 0);

    const netPayable = previewBill?.netPayable ?? 0;
    const discountCheck = validateDiscountForStaff({
      profile,
      discountType: pDiscountType,
      discountValue: pDiscountValueNum,
      grossTotal: previewBill?.grossTotal ?? 0,
    });
    if (!discountCheck.allowed) {
      setError(discountCheck.error ?? 'Discount not allowed.');
      return;
    }

    const paidNow =
      pPaymentMode === 'due'
        ? 0
        : String(pAmountPaidInput).trim() === ''
          ? netPayable
          : Math.max(0, Number(pAmountPaidInput) || 0);

    if (paidNow > netPayable) {
      setError('Paid amount cannot exceed the payable total.');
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
      const closingTimer = computeSessionTimer(
        { ...session, actual_end_at: endIso },
        new Date(endIso).getTime()
      );
      const closing = computeSessionBill({
        elapsedSeconds: closingTimer.elapsedSeconds,
        hourlyRate: liveRate,
        extraControllers: session.extra_controllers,
        extraControllerRate: session.extra_controller_rate_snapshot,
        foodSubtotal,
        discountType: pDiscountType,
        discountValue: pDiscountValueNum,
      });

      const splits: PaymentSplit[] =
        paidNow > 0 ? [{ mode: pPaymentMode, amount: paidNow }] : [];

      const { error: closeError } = await supabase
        .from('sessions')
        .update({
          status: 'completed',
          actual_end_at: endIso,
          paused_at: null,
          discount_type: pDiscountValueNum > 0 ? pDiscountType : null,
          discount_value: pDiscountValueNum,
          discount_reason: pDiscountReason.trim() || null,
          gaming_subtotal: closing.gamingSubtotal,
          food_subtotal: closing.foodSubtotal,
          final_total: closing.netPayable,
          amount_paid: paidNow,
          payment_splits: splits,
          closed_by: profile.id,
        })
        .eq('id', session.id);
      throwOn(closeError);

      const { error: auditError } = await supabase.from('audit_logs').insert({
        actor_id: profile.id,
        action:
          pDiscountValueNum > 0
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
          discount_type: pDiscountValueNum > 0 ? pDiscountType : null,
          discount_value: pDiscountValueNum,
          discount_reason: pDiscountReason.trim() || null,
          final_total: closing.netPayable,
          amount_paid: paidNow,
          payment_mode: paymentMode,
        },
      });
      throwOn(auditError);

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
        extraControllers: session.extra_controllers,
        extraControllerRate: session.extra_controller_rate_snapshot,
        foodItems: visibleFoodOrders.map((o) => ({
          name: o.item_name_snapshot,
          qty: o.qty,
          price: Number(o.unit_price_snapshot),
        })),
        foodSubtotal: closing.foodSubtotal,
        discountType: pDiscountValueNum > 0 ? pDiscountType : null,
        discountValue: pDiscountValueNum,
        discountReason: pDiscountReason.trim() || null,
        grossTotal: closing.grossTotal,
        netPayable: closing.netPayable,
        amountPaid: paidNow,
        paymentMode: pPaymentMode,
        closedBy: profile.full_name,
        currencySymbol,
        gstNumber,
        gstRate: gstRate ?? 0,
      };
      setReceipt(receiptData);
    }, {
      kind: 'session.checkout',
      payload: {
        discountType: pDiscountType,
        discountValue: pDiscountValue,
        discountReason: pDiscountReason,
        paymentMode: pPaymentMode,
        amountPaidInput: pAmountPaidInput,
      },
    });
  }

  async function switchNowPlaying(gameId: string | null, payload?: Record<string, unknown>) {
    const targetGameId = (payload?.gameId ?? gameId) as string | null;
    gameId = targetGameId;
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
        enqueue('session.switch_game', { gameId });
        setError('Action queued — will sync when online.');
      } else {
        setError(err instanceof Error ? err.message : 'Could not switch game.');
      }
    }
  }

  const activeGames = (session?.game_ids ?? [])
    .map((gid) => gamesMap.get(gid))
    .filter((g): g is GameCatalogItem => Boolean(g));

  const canBillControllers = Number(station.extra_controller_rate) > 0;

  return (
    <>
      {receipt && (
        <Receipt data={receipt} onClose={() => { setReceipt(null); onClose(); }} />
      )}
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
                  onChange={(e) => setPhone(e.target.value)}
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

            {games.length > 0 && (
              <div className="space-y-2">
                <Label>Games</Label>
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
                              prev.includes(game.id)
                                ? prev.filter((id) => id !== game.id)
                                : [...prev, game.id]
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
                          {Number(game.hourly_rate) > Number(station.hourly_rate) && (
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

            {canBillControllers && (
              <div className="space-y-2">
                <Label>Extra controllers</Label>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setPads((p) => Math.max(0, p - 1))}
                  >
                    &minus;
                  </Button>
                  <span className="w-8 text-center font-mono text-sm tabular-nums text-zinc-100">
                    {pads}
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
                    {formatCurrency(Number(station.extra_controller_rate), currencySymbol)}
                    /hr each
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
                        foodSubtotal,
                      }).netPayable,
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

                {activeGames.length > 0 && (
                  <div className="space-y-2 border-t border-[#1e1e22] pt-4">
                    <Label>Game activity</Label>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] text-zinc-400">Now playing</span>
                      <select
                        className="flex-1 rounded-md border border-[#2a2a30] bg-[#0e0e10] px-2 py-1 text-[11px] text-zinc-100"
                        value={nowPlayingGameId ?? ''}
                        onChange={(e) =>
                          switchNowPlaying(e.target.value || null)
                        }
                      >
                        <option value="">— none —</option>
                        {activeGames.map((g) => (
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
                    const isOwner = profile.role === 'owner';

                    if (graceUsed && !isOwner) {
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
                    {profile.role === 'owner'
                      ? 'Owner: uncapped.'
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
                      placeholder={String(previewBill.netPayable)}
                      value={amountPaidInput}
                      onChange={(e) => setAmountPaidInput(e.target.value)}
                      disabled={paymentMode === 'due'}
                      className="font-mono tabular-nums"
                    />
                  </div>
                </div>

                <div className="flex justify-between border-t border-[#1e1e22] pt-3">
                  <span className="text-sm text-zinc-400">Payable</span>
                  <span className="font-mono text-xl tabular-nums text-zinc-50">
                    {formatCurrency(previewBill.netPayable, currencySymbol)}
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
