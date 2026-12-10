import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { isOwner } from '@/lib/permissions';
import { serverNowMs } from '@/lib/server-clock';
import { FloorGrid } from '@/components/floor/FloorGrid';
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

async function LiveFloorContent() {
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
    { data: settings },
    { data: stations },
    { data: sessions },
    { data: foodOrders },
    { data: bookings },
    { data: games },
    { data: customers },
    { data: menuItems },
  ] = await Promise.all([
    supabase.from('profiles').select('*').eq('id', user.id).single<Profile>(),
    supabase.from('cafe_settings').select('*').eq('id', 1).single<CafeSettings>(),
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
  ]);

  if (!profile) {
    redirect('/login');
  }

  const renderedAtMs = serverNowMs();

  const safeSettings: CafeSettings = settings ?? {
    id: 1,
    cafe_name: 'Multiverse',
    maps_url: '',
    default_booking_reminder: 'Please bring your own headphones and arrive 5 mins early.',
    currency_symbol: '₹',
    opening_cash_balance: 0,
    opening_bank_balance: 0,
    whatsapp_cloud_enabled: false,
    gst_number: null,
    gst_rate: 0,
    happy_hour_enabled: false,
    happy_hour_start: '14:00',
    happy_hour_end: '17:00',
    happy_hour_discount_percent: 50,
    updated_at: new Date(0).toISOString(),
  };

  return (
    <FloorGrid
      isOwnerRole={isOwner(profile)}
      initialSettings={safeSettings}
      initialStations={stations ?? []}
      initialSessions={sessions ?? []}
      initialFoodOrders={foodOrders ?? []}
      initialBookings={bookings ?? []}
      initialGames={games ?? []}
      initialCustomers={customers ?? []}
      initialMenuItems={menuItems ?? []}
      profile={profile}
      initialNowMs={renderedAtMs}
    />
  );
}

export default function LiveFloorPage() {
  return (
    <Suspense
      fallback={
        <div className="rounded-xl border border-zinc-800 bg-[#111114] p-8 text-sm text-zinc-400">
          Syncing live floor stations...
        </div>
      }
    >
      <LiveFloorContent />
    </Suspense>
  );
}
