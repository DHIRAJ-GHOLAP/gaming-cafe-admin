import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import {
  CustomerDirectory,
  type CustomerRow,
} from '@/components/customers/CustomerDirectory';
import { getLoyaltyTier } from '@/lib/loyalty';
import { computeControllerSeconds, computeSessionBill } from '@/lib/billing';
import type { ReceiptData } from '@/components/floor/Receipt';
import type {
  CafeSettings,
  Customer,
  GameCatalogItem,
  Session,
  SessionControllerEvent,
  SessionFoodOrder,
  Station,
} from '@/types/database';

function sessionSeconds(session: Session): number {
  const startMs = new Date(session.started_at).getTime();
  const endMs = session.actual_end_at
    ? new Date(session.actual_end_at).getTime()
    : session.paused_at
      ? new Date(session.paused_at).getTime()
      : Date.now();
  return Math.max(
    0,
    Math.floor((endMs - startMs) / 1000) -
      Math.max(0, Number(session.total_paused_seconds) || 0)
  );
}

async function CustomersContent() {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  const [
    { data: customers },
    { data: sessions },
    { data: stations },
    { data: settings },
    { data: foodOrders },
    { data: games },
    { data: profiles },
    { data: controllerEvents },
  ] = await Promise.all([
    supabase.from('customers').select('*').returns<Customer[]>(),
    supabase.from('sessions').select('*').returns<Session[]>(),
    supabase.from('stations').select('*').returns<Station[]>(),
    supabase
      .from('cafe_settings')
      .select('*')
      .eq('id', 1)
      .single<CafeSettings>(),
    supabase
      .from('session_food_orders')
      .select('*')
      .returns<SessionFoodOrder[]>(),
    supabase.from('games_catalog').select('*').returns<GameCatalogItem[]>(),
    supabase
      .from('profiles')
      .select('id, full_name')
      .returns<{ id: string; full_name: string }[]>(),
    supabase
      .from('session_controller_events')
      .select('*')
      .returns<SessionControllerEvent[]>(),
  ]);

  const stationById = new Map((stations ?? []).map((s) => [s.id, s]));
  const gameTitles = new Map((games ?? []).map((g) => [g.id, g.title]));
  const staffNames = new Map((profiles ?? []).map((p) => [p.id, p.full_name]));
  const foodBySession = new Map<string, SessionFoodOrder[]>();
  for (const order of foodOrders ?? []) {
    const list = foodBySession.get(order.session_id) ?? [];
    list.push(order);
    foodBySession.set(order.session_id, list);
  }

  const playersBySession = new Map<string, SessionControllerEvent[]>();
  for (const event of controllerEvents ?? []) {
    const list = playersBySession.get(event.session_id) ?? [];
    list.push(event);
    playersBySession.set(event.session_id, list);
  }

  const currencySymbol = settings?.currency_symbol ?? '₹';

  const customerTokenByPhone = new Map(
    (customers ?? []).map((c) => [c.phone, c.public_token])
  );

  // Rebuild the receipt of a closed session from the saved rows, so staff can
  // open it again later from the customer page.
  function buildReceipt(session: Session, customerName: string | null): ReceiptData {
    const station = stationById.get(session.station_id);
    const elapsedSeconds = sessionSeconds(session);
    const hourlyRate = Number(session.hourly_rate_snapshot) || 0;
    const foodSubtotal = Number(session.food_subtotal) || 0;
    const discountValue = Number(session.discount_value) || 0;
    const players = playersBySession.get(session.id) ?? [];
    const controllerSeconds =
      players.length > 0
        ? computeControllerSeconds({
            events: players,
            sessionStartMs: new Date(session.started_at).getTime(),
            effectiveEndMs: new Date(
              session.actual_end_at ?? session.started_at
            ).getTime(),
            maxSeconds: elapsedSeconds,
          })
        : undefined;
    const bill = computeSessionBill({
      elapsedSeconds,
      hourlyRate,
      extraControllers: session.extra_controllers,
      extraControllerRate: Number(session.extra_controller_rate_snapshot) || 0,
      controllerSeconds,
      foodSubtotal,
      discountType: session.discount_type,
      discountValue,
    });
    const amountPaid = Number(session.amount_paid) || 0;

    return {
      sessionId: session.id,
      customerPhone: session.customer_phone,
      cafeName: settings?.cafe_name ?? 'Multiverse',
      stationName: station?.name ?? 'Station',
      slotNumber: station?.slot_number ?? 0,
      customerName,
      games: (session.game_ids ?? [])
        .map((id) => gameTitles.get(id))
        .filter((title): title is string => Boolean(title)),
      startedAt: session.started_at,
      endedAt: session.actual_end_at ?? session.started_at,
      durationSeconds: elapsedSeconds,
      hourlyRate,
      gamingCharge: bill.gamingCharge,
      controllerCharge: bill.controllerCharge,
      // Count every player who joined, even if they were later removed.
      extraControllers:
        players.length > 0 ? players.length : session.extra_controllers,
      extraControllerRate: Number(session.extra_controller_rate_snapshot) || 0,
      foodItems: (foodBySession.get(session.id) ?? []).map((order) => ({
        name: order.item_name_snapshot,
        qty: order.qty,
        price: Number(order.unit_price_snapshot) || 0,
      })),
      foodSubtotal,
      discountType: session.discount_type,
      discountValue,
      discountReason: session.discount_reason,
      grossTotal: bill.grossTotal,
      netPayable: Number(session.final_total) || bill.netPayable,
      amountPaid,
      paymentMode:
        session.payment_splits?.[0]?.mode ?? (amountPaid > 0 ? 'cash' : 'due'),
      closedBy: (session.closed_by && staffNames.get(session.closed_by)) || 'Staff',
      currencySymbol,
      gstNumber: settings?.gst_number ?? null,
      gstRate: Number(settings?.gst_rate) || 0,
      historyUrl: customerTokenByPhone.get(session.customer_phone)
        ? `/r/${customerTokenByPhone.get(session.customer_phone)}`
        : null,
    };
  }

  const sessionsByPhone = new Map<string, Session[]>();

  for (const session of sessions ?? []) {
    const list = sessionsByPhone.get(session.customer_phone) ?? [];
    list.push(session);
    sessionsByPhone.set(session.customer_phone, list);
  }

  const rows: CustomerRow[] = (customers ?? []).map((customer) => {
    const history = [...(sessionsByPhone.get(customer.phone) ?? [])].sort(
      (a, b) =>
        new Date(b.started_at).getTime() - new Date(a.started_at).getTime()
    );
    const closed = history.filter((s) => s.status === 'completed');
    const spend = closed.reduce(
      (sum, s) => sum + Number(s.final_total || 0),
      0
    );
    const paid = closed.reduce((sum, s) => sum + Number(s.amount_paid || 0), 0);

    return {
      phone: customer.phone,
      name: customer.name,
      notes: customer.notes,
      visits: closed.length,
      seconds: closed.reduce((sum, s) => sum + sessionSeconds(s), 0),
      spend,
      dues: Math.max(0, Math.round(spend - paid)),
      loyaltyTier: getLoyaltyTier(closed.length),
      loyaltyPoints: Math.floor(spend / 10),
      freeMinutes: Number(customer.free_minutes) || 0,
      active: history.some((s) => s.status === 'active' || s.status === 'paused'),
      lastVisitAt: history[0]?.started_at ?? null,
      history: history.slice(0, 20).map((s) => ({
        id: s.id,
        station: stationById.get(s.station_id)?.name ?? 'Station',
        startedAt: s.started_at,
        endedAt: s.actual_end_at,
        status: s.status,
        total: Number(s.final_total || 0),
        paid: Number(s.amount_paid || 0),
        receipt: s.status === 'completed' ? buildReceipt(s, customer.name) : null,
      })),
    };
  });

  rows.sort((a, b) =>
    (b.lastVisitAt ?? '').localeCompare(a.lastVisitAt ?? '')
  );

  return <CustomerDirectory rows={rows} currencySymbol={currencySymbol} />;
}

export default function CustomersPage() {
  return (
    <Suspense
      fallback={
        <div className="rounded-xl border border-zinc-800 bg-[#111114] p-8 text-sm text-zinc-400">
          Loading customer directory...
        </div>
      }
    >
      <CustomersContent />
    </Suspense>
  );
}
