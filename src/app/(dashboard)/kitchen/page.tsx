import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { KitchenBoard, type KitchenOrder } from '@/components/kitchen/KitchenBoard';
import type {
  Customer,
  Profile,
  Session,
  SessionFoodOrder,
  Station,
} from '@/types/database';

async function KitchenContent() {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  const [
    { data: profile },
    { data: orders },
    { data: sessions },
    { data: stations },
    { data: customers },
  ] = await Promise.all([
    supabase.from('profiles').select('*').eq('id', user.id).single<Profile>(),
    supabase
      .from('session_food_orders')
      .select('*')
      .order('created_at', { ascending: true })
      .returns<SessionFoodOrder[]>(),
    supabase
      .from('sessions')
      .select('*')
      .in('status', ['active', 'paused'])
      .returns<Session[]>(),
    supabase.from('stations').select('*').returns<Station[]>(),
    supabase.from('customers').select('*').returns<Customer[]>(),
  ]);

  if (!profile || !profile.is_active) {
    redirect('/login');
  }

  const sessionById = new Map((sessions ?? []).map((s) => [s.id, s]));
  const stationById = new Map((stations ?? []).map((s) => [s.id, s]));
  const customerName = new Map(
    (customers ?? []).map((c) => [c.phone, c.name])
  );

  const rows: KitchenOrder[] = (orders ?? [])
    .filter((order) => (order.status ?? 'pending') !== 'delivered')
    .map((order) => {
      const session = sessionById.get(order.session_id);
      const station = session ? stationById.get(session.station_id) : undefined;
      return {
        id: order.id,
        sessionId: order.session_id,
        tableLabel: station
          ? `#${String(station.slot_number).padStart(2, '0')} ${station.name}`
          : 'Table',
        customerName: session
          ? customerName.get(session.customer_phone) ?? null
          : null,
        customerPhone: session?.customer_phone ?? '',
        itemName: order.item_name_snapshot,
        qty: order.qty,
        status: (order.status === 'ready' ? 'ready' : 'pending') as
          | 'pending'
          | 'ready',
        createdAt: order.created_at,
        readyAt: order.ready_at ?? null,
      };
    })
    // Only orders of live sessions belong on the board.
    .filter((order) => sessionById.has(order.sessionId));

  return (
    <KitchenBoard
      orders={rows}
      role={profile.role}
      profileId={profile.id}
      staffName={profile.full_name}
    />
  );
}

export default function KitchenPage() {
  return (
    <Suspense
      fallback={
        <div className="text-sm text-zinc-400">Loading kitchen orders...</div>
      }
    >
      <KitchenContent />
    </Suspense>
  );
}
