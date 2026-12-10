import { notFound } from 'next/navigation';
import { createAdminClient } from '@/lib/supabase/admin';
import type {
  CafeSettings,
  Customer,
  GameCatalogItem,
  Session,
  SessionControllerEvent,
  SessionFoodOrder,
  Station,
} from '@/types/database';
import type { ReceiptData } from '@/components/floor/Receipt';
import { computeControllerSeconds, computeSessionBill } from '@/lib/billing';
import CustomerHistory from '@/components/customers/CustomerHistory';

interface FeedbackRow {
  session_id: string;
  rating: number;
  comment: string | null;
}

function sessionSeconds(session: Session): number {
  const startMs = new Date(session.started_at).getTime();
  const endMs = session.actual_end_at
    ? new Date(session.actual_end_at).getTime()
    : Date.now();
  return Math.max(0, Math.floor((endMs - startMs) / 1000) - Math.max(0, Number(session.total_paused_seconds) || 0));
}

export default async function CustomerHistoryPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const admin = createAdminClient();

  const { data: customer } = await admin
    .from('customers')
    .select('*')
    .eq('public_token', token)
    .maybeSingle<Customer>();

  if (!customer) notFound();

  const [
    { data: sessions },
    { data: stations },
    { data: settings },
    { data: foodOrders },
    { data: games },
    { data: controllerEvents },
    { data: feedback },
  ] = await Promise.all([
    admin.from('sessions').select('*').eq('customer_phone', customer.phone).returns<Session[]>(),
    admin.from('stations').select('*').returns<Station[]>(),
    admin.from('cafe_settings').select('*').eq('id', 1).single<CafeSettings>(),
    admin.from('session_food_orders').select('*').returns<SessionFoodOrder[]>(),
    admin.from('games_catalog').select('*').returns<GameCatalogItem[]>(),
    admin.from('session_controller_events').select('*').returns<SessionControllerEvent[]>(),
    admin.from('feedback').select('session_id, rating, comment').eq('customer_phone', customer.phone).returns<FeedbackRow[]>(),
  ]);

  const stationById = new Map((stations ?? []).map((s) => [s.id, s]));
  const gameTitles = new Map((games ?? []).map((g) => [g.id, g.title]));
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
  const feedbackBySession = new Map<string, FeedbackRow>();
  for (const f of feedback ?? []) feedbackBySession.set(f.session_id, f);

  const currencySymbol = settings?.currency_symbol ?? '₹';

  const completed = (sessions ?? [])
    .filter((s) => s.status === 'completed')
    .sort((a, b) => new Date(b.started_at).getTime() - new Date(a.started_at).getTime());

  const receipts: (ReceiptData & { feedbackRating: number | null; feedbackComment: string | null })[] = completed.map((session) => {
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
            effectiveEndMs: new Date(session.actual_end_at ?? session.started_at).getTime(),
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
    const f = feedbackBySession.get(session.id);
    return {
      sessionId: session.id,
      customerPhone: session.customer_phone,
      cafeName: settings?.cafe_name ?? 'Multiverse',
      stationName: station?.name ?? 'Station',
      slotNumber: station?.slot_number ?? 0,
      customerName: customer.name,
      games: (session.game_ids ?? [])
        .map((id) => gameTitles.get(id))
        .filter((t): t is string => Boolean(t)),
      startedAt: session.started_at,
      endedAt: session.actual_end_at ?? session.started_at,
      durationSeconds: elapsedSeconds,
      hourlyRate,
      gamingCharge: bill.gamingCharge,
      controllerCharge: bill.controllerCharge,
      extraControllers: session.extra_controllers,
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
      amountPaid: Number(session.amount_paid) || 0,
      paymentMode:
        session.payment_splits?.[0]?.mode ??
        (Number(session.amount_paid) > 0 ? 'cash' : 'due'),
      closedBy: 'Staff',
      currencySymbol,
      gstNumber: settings?.gst_number ?? null,
      gstRate: Number(settings?.gst_rate) || 0,
      historyUrl: `/r/${token}`,
      feedbackRating: f?.rating ?? null,
      feedbackComment: f?.comment ?? null,
    };
  });

  return (
    <CustomerHistory
      customerName={customer.name}
      customerPhone={customer.phone}
      token={token}
      receipts={receipts}
    />
  );
}