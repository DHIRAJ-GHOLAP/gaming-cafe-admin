import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { isOwner } from '@/lib/permissions';
import { AnnouncementComposer } from '@/components/announcements/AnnouncementComposer';
import type {
  Announcement,
  CafeSettings,
  Customer,
  Profile,
  Session,
} from '@/types/database';

async function AnnouncementsContent() {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .single<Profile>();
  if (!isOwner(profile)) redirect('/');

  const [{ data: announcements }, { data: customers }, { data: sessions }, { data: settings }] =
    await Promise.all([
      supabase
        .from('announcements')
        .select('*')
        .order('sent_at', { ascending: false })
        .returns<Announcement[]>(),
      supabase.from('customers').select('phone, name').returns<Pick<Customer, 'phone' | 'name'>[]>(),
      supabase
        .from('sessions')
        .select('customer_phone, started_at, status, final_total')
        .returns<
          Pick<Session, 'customer_phone' | 'started_at' | 'status' | 'final_total'>[]
        >(),
      supabase
        .from('cafe_settings')
        .select('cafe_name')
        .eq('id', 1)
        .single<Pick<CafeSettings, 'cafe_name'>>(),
    ]);

  return (
    <AnnouncementComposer
      initialAnnouncements={announcements ?? []}
      customers={customers ?? []}
      sessions={sessions ?? []}
      cafeName={settings?.cafe_name ?? 'Multiverse'}
    />
  );
}

export default function AnnouncementsPage() {
  return (
    <Suspense
      fallback={
        <div className="rounded-xl border border-zinc-800 bg-[#111114] p-8 text-sm text-zinc-400">
          Loading announcements...
        </div>
      }
    >
      <AnnouncementsContent />
    </Suspense>
  );
}
