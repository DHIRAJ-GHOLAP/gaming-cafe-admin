import { createClient } from '@/lib/supabase/client';
import { registerProcessor } from '@/lib/offline-queue';
import { computeSessionBill } from '@/lib/billing';
import type { QueuedAction } from '@/lib/offline-queue';

function client() {
  return createClient();
}

registerProcessor('session.start', async (action: QueuedAction) => {
  const p = action.payload as any; // eslint-disable-line @typescript-eslint/no-explicit-any
  const supabase = client();
  const cleanPhone = String(p.phone ?? '').replace(/\D/g, '');
  if (cleanPhone.length < 10) throw new Error('bad phone');
  const rate = Number(p.hourlyRate ?? 0) || 0;
  const { error: customerError } = await supabase.from('customers').upsert(
    { phone: cleanPhone, ...(p.name ? { name: String(p.name).trim() } : {}) },
    { onConflict: 'phone' }
  );
  if (customerError) throw customerError;
  const { data: inserted, error: insertError } = await supabase
    .from('sessions')
    .upsert(
      {
        id: p.sessionId,
        station_id: p.stationId ?? null,
      customer_phone: cleanPhone,
      hourly_rate_snapshot: rate,
      extra_controllers: p.pads ?? 0,
      extra_controller_rate_snapshot:
        (p.pads ?? 0) > 0 ? Number(p.extraControllerRate ?? 0) || 0 : 0,
      game_ids: p.gameIds ?? [],
      status: 'active',
      created_by: p.profileId,
      // A late start keeps the earlier start time, so the bill covers it.
      ...(p.startedAt ? { started_at: p.startedAt } : {}),
      },
      { onConflict: 'id' }
    )
    .select('id, started_at')
    .single();
  if (insertError) throw insertError;
  if (!inserted) throw new Error('session not created');
  const minutes = Number(p.minutes ?? 0);
  if (minutes > 0) {
    const expectedEnd = new Date(
      new Date(inserted.started_at).getTime() + minutes * 60_000
    ).toISOString();
    const { error: endError } = await supabase
      .from('sessions')
      .update({ expected_end_at: expectedEnd })
      .eq('id', inserted.id);
    if (endError) throw endError;
  }
  const gameIds = (p.gameIds ?? []) as string[];
  if (gameIds.length > 0) {
    await supabase.from('session_game_events').insert({
      session_id: inserted.id,
      game_id: gameIds[0],
      title_snapshot: null,
      started_at: inserted.started_at,
      created_by: p.profileId,
    });
  }
  await supabase.from('audit_logs').insert({
    actor_id: p.profileId,
    action: 'session.start',
    entity_table: 'sessions',
    entity_id: inserted.id,
    old_value: null,
    new_value: { station_id: p.stationId, customer_phone: cleanPhone, minutes, game_ids: gameIds, hourly_rate: rate, offline_replay: true },
  });
});

registerProcessor('session.pause', async (action: QueuedAction) => {
  const p = action.payload as any; // eslint-disable-line @typescript-eslint/no-explicit-any
  const supabase = client();
  const { error: pauseError } = await supabase
    .from('sessions')
    .update({ status: 'paused', paused_at: p.pausedAt ?? new Date().toISOString() })
    .eq('id', p.sessionId);
  if (pauseError) throw pauseError;
  await supabase.from('audit_logs').insert({
    actor_id: p.profileId,
    action: 'session.pause',
    entity_table: 'sessions',
    entity_id: p.sessionId,
    old_value: { status: 'active' },
    new_value: { status: 'paused', offline_replay: true },
  });
});

registerProcessor('session.resume', async (action: QueuedAction) => {
  const p = action.payload as any; // eslint-disable-line @typescript-eslint/no-explicit-any
  const supabase = client();
  const pausedSeconds = p.pausedAt
    ? Math.max(0, Math.round((Date.now() - new Date(p.pausedAt).getTime()) / 1000))
    : 0;
  const expectedEnd = p.expectedEndAt
    ? new Date(new Date(p.expectedEndAt).getTime() + pausedSeconds * 1000).toISOString()
    : null;
  const { error: resumeError } = await supabase
    .from('sessions')
    .update({
      status: 'active',
      paused_at: null,
      total_paused_seconds: Number(p.totalPausedSeconds ?? 0) + pausedSeconds,
      expected_end_at: expectedEnd,
    })
    .eq('id', p.sessionId);
  if (resumeError) throw resumeError;
  await supabase.from('audit_logs').insert({
    actor_id: p.profileId,
    action: 'session.resume',
    entity_table: 'sessions',
    entity_id: p.sessionId,
    old_value: { status: 'paused' },
    new_value: { status: 'active', offline_replay: true },
  });
});

registerProcessor('session.extend', async (action: QueuedAction) => {
  const p = action.payload as any; // eslint-disable-line @typescript-eslint/no-explicit-any
  const supabase = client();
  const base = p.expectedEndAt ? new Date(p.expectedEndAt).getTime() : Date.now();
  const update: Record<string, unknown> = {
    expected_end_at: new Date(base + Number(p.addMinutes ?? 0) * 60_000).toISOString(),
  };
  const wantsGrace = Boolean(p.expired) && !Boolean(p.graceHourUsed);
  // grace only for non-owners; snapshot may not carry expired; use provided
  if (wantsGrace && !p.isOwner) update.grace_hour_used = true;
  let { error: extendError } = await supabase
    .from('sessions')
    .update(update)
    .eq('id', p.sessionId);
  if (extendError && /grace_hour_used/i.test(extendError.message)) {
    delete update.grace_hour_used;
    ({ error: extendError } = await supabase
      .from('sessions')
      .update(update)
      .eq('id', p.sessionId));
  }
  if (extendError) throw extendError;
  await supabase.from('audit_logs').insert({
    actor_id: p.profileId,
    action: 'session.extend',
    entity_table: 'sessions',
    entity_id: p.sessionId,
    old_value: { expected_end_at: p.expectedEndAt },
    new_value: { added_minutes: p.addMinutes, offline_replay: true },
  });
});

registerProcessor('session.transfer', async (action: QueuedAction) => {
  const p = action.payload as any; // eslint-disable-line @typescript-eslint/no-explicit-any
  const supabase = client();
  const { error: transferError } = await supabase
    .from('sessions')
    .update({ station_id: p.targetId })
    .eq('id', p.sessionId);
  if (transferError) throw transferError;
  await supabase.from('audit_logs').insert({
    actor_id: p.profileId,
    action: 'session.transfer',
    entity_table: 'sessions',
    entity_id: p.sessionId,
    old_value: { station_id: p.sourceStationId },
    new_value: { station_id: p.targetId, station_name: p.targetName, offline_replay: true },
  });
});

registerProcessor('session.food_add', async (action: QueuedAction) => {
  const p = action.payload as any; // eslint-disable-line @typescript-eslint/no-explicit-any
  const supabase = client();
  const { data: existing } = await supabase
    .from('session_food_orders')
    .select('id')
    .eq('id', p.orderId)
    .maybeSingle();
  const isNew = !existing;
  const { data: created, error: foodError } = await supabase
    .from('session_food_orders')
    .upsert(
      {
        id: p.orderId,
        session_id: p.sessionId,
        menu_item_id: p.itemId,
      item_name_snapshot: p.itemName,
      qty: 1,
      unit_price_snapshot: p.price,
      },
      { onConflict: 'id' }
    )
    .select('*')
    .single();
  if (foodError) throw foodError;
  if (isNew && p.stockQty !== null && p.stockQty > 0) {
    await supabase
      .from('menu_items')
      .update({ stock_qty: p.stockQty - 1 })
      .eq('id', p.itemId);
  }
  if (created) {
    await supabase.from('audit_logs').insert({
      actor_id: p.profileId,
      action: 'session.food_add',
      entity_table: 'session_food_orders',
      entity_id: created.id,
      old_value: null,
      new_value: { session_id: p.sessionId, item: p.itemName, qty: 1, unit_price: p.price, offline_replay: true },
    });
  }
});

registerProcessor('session.food_remove', async (action: QueuedAction) => {
  const p = action.payload as any; // eslint-disable-line @typescript-eslint/no-explicit-any
  const supabase = client();
  const { error: removeError } = await supabase
    .from('session_food_orders')
    .delete()
    .eq('id', p.orderId);
  if (removeError) throw removeError;
  if (p.menuItemId) {
    // best-effort stock restore skipped (no current qty snapshot)
  }
  await supabase.from('audit_logs').insert({
    actor_id: p.profileId,
    action: 'session.food_remove',
    entity_table: 'session_food_orders',
    entity_id: p.orderId,
    old_value: { id: p.orderId },
    new_value: { offline_replay: true },
  });
});

registerProcessor('session.checkout', async (action: QueuedAction) => {
  const p = action.payload as any; // eslint-disable-line @typescript-eslint/no-explicit-any
  const supabase = client();
  const endIso = new Date().toISOString();
  await supabase
    .from('session_game_events')
    .update({ ended_at: endIso })
    .eq('session_id', p.sessionId)
    .is('ended_at', null);
  const discountValue = Number(p.discountValue ?? 0);
  const hourlyRate = Number(p.hourlyRate ?? 0);
  const startedAt = p.startedAt ? new Date(p.startedAt).getTime() : Date.now();
  const elapsedSeconds = Math.max(0, Math.floor((new Date(endIso).getTime() - startedAt) / 1000));
  const closing = computeSessionBill({
    elapsedSeconds,
    hourlyRate,
    extraControllers: Number(p.extraControllers ?? 0),
    extraControllerRate: Number(p.extraControllerRate ?? 0),
    foodSubtotal: Number(p.foodSubtotal ?? 0),
    discountType: discountValue > 0 ? (p.discountType as 'flat' | 'percent') : null,
    discountValue,
  });
  const finalTotal = closing.netPayable;
  const paidNow = p.paymentMode === 'due'
    ? 0
    : String(p.amountPaidInput ?? '').trim() === ''
      ? finalTotal
      : Math.max(0, Number(p.amountPaidInput) || 0);
  const splits = paidNow > 0 ? [{ mode: p.paymentMode, amount: paidNow }] : [];
  const { error: closeError } = await supabase
    .from('sessions')
    .update({
      status: 'completed',
      actual_end_at: endIso,
      paused_at: null,
      discount_type: discountValue > 0 ? p.discountType : null,
      discount_value: discountValue,
      discount_reason: (p.discountReason ?? '').trim() || null,
      gaming_subtotal: closing.gamingSubtotal,
      food_subtotal: closing.foodSubtotal,
      final_total: finalTotal,
      amount_paid: paidNow,
      payment_splits: splits,
      closed_by: p.profileId,
    })
    .eq('id', p.sessionId);
  if (closeError) throw closeError;
  await supabase.from('audit_logs').insert({
    actor_id: p.profileId,
    action: discountValue > 0 ? 'session.checkout_with_discount' : 'session.checkout',
    entity_table: 'sessions',
    entity_id: p.sessionId,
    old_value: { status: 'active' },
    new_value: { status: 'completed', offline_replay: true },
  });
});

registerProcessor('session.switch_game', async (action: QueuedAction) => {
  const p = action.payload as any; // eslint-disable-line @typescript-eslint/no-explicit-any
  const supabase = client();
  // close open event
  const { data: openEvents } = await supabase
    .from('session_game_events')
    .select('id')
    .eq('session_id', p.sessionId)
    .is('ended_at', null);
  for (const ev of openEvents ?? []) {
    await supabase
      .from('session_game_events')
      .update({ ended_at: new Date().toISOString() })
      .eq('id', ev.id);
  }
  if (p.gameId) {
    await supabase.from('session_game_events').insert({
      session_id: p.sessionId,
      game_id: p.gameId,
      title_snapshot: null,
      started_at: new Date().toISOString(),
      created_by: p.profileId,
    });
  }
});
