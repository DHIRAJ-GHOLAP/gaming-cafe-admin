import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { DashboardShell } from '@/components/layout/DashboardShell';
import type { CafeSettings, Profile } from '@/types/database';

const FALLBACK_SETTINGS: CafeSettings = {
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
  updated_at: new Date(0).toISOString(),
};

async function AuthenticatedLayoutContent({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  const [{ data: profile }, { data: settings }] = await Promise.all([
    supabase
      .from('profiles')
      .select('id, full_name, role, max_discount_percent, can_apply_discount, is_active, created_at')
      .eq('id', user.id)
      .single<Profile>(),
    supabase
      .from('cafe_settings')
      .select('*')
      .eq('id', 1)
      .single<CafeSettings>(),
  ]);

  if (!profile || !profile.is_active) {
    redirect('/login');
  }

  return (
    <DashboardShell
      profile={profile}
      initialSettings={settings ?? FALLBACK_SETTINGS}
    >
      {children}
    </DashboardShell>
  );
}

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#09090B] flex items-center justify-center text-sm text-zinc-400">
          Loading Floor Command...
        </div>
      }
    >
      <AuthenticatedLayoutContent>{children}</AuthenticatedLayoutContent>
    </Suspense>
  );
}
