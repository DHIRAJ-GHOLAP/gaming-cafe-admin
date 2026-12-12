import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { BookingsManager } from '@/components/bookings/BookingsManager';
import type {
  Booking,
  CafeSettings,
  Customer,
  Station,
} from '@/types/database';

async function BookingsContent() {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  const [{ data: bookings }, { data: stations }, { data: customers }, { data: settings }] =
    await Promise.all([
      supabase.from('bookings').select('*').returns<Booking[]>(),
      supabase.from('stations').select('*').returns<Station[]>(),
      supabase.from('customers').select('phone, name').returns<Pick<Customer, 'phone' | 'name'>[]>(),
      supabase
        .from('cafe_settings')
        .select('cafe_name, default_booking_reminder, whatsapp_cloud_enabled, currency_symbol')
        .eq('id', 1)
        .single<
          Pick<
            CafeSettings,
            'cafe_name' | 'default_booking_reminder' | 'whatsapp_cloud_enabled' | 'currency_symbol'
          >
        >(),
    ]);

  const today = new Date();
  const todayDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(
    2,
    '0'
  )}-${String(today.getDate()).padStart(2, '0')}`;

  return (
    <BookingsManager
      initialBookings={bookings ?? []}
      stations={(stations ?? [])
        .filter((s) => s.is_active)
        .sort((a, b) => a.slot_number - b.slot_number)}
      customers={customers ?? []}
      defaultReminder={
        settings?.default_booking_reminder ??
        'Please bring your own headphones and arrive 5 mins early.'
      }
      cafeName={settings?.cafe_name ?? 'Multiverse'}
      currencySymbol={settings?.currency_symbol ?? '₹'}
      todayDate={todayDate}
      whatsappCloudEnabled={settings?.whatsapp_cloud_enabled ?? false}
    />
  );
}

export default function BookingsPage() {
  return (
    <Suspense
      fallback={
        <div className="rounded-xl border border-zinc-800 bg-[#111114] p-8 text-sm text-zinc-400">
          Loading bookings...
        </div>
      }
    >
      <BookingsContent />
    </Suspense>
  );
}
