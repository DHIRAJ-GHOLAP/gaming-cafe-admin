import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { isOwner } from '@/lib/permissions';
import { PhasePlaceholder } from '@/components/layout/PhasePlaceholder';
import type { Profile } from '@/types/database';

export default async function AnnouncementsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const { data: profile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .single<Profile>();
  if (!isOwner(profile)) redirect('/');

  return (
    <PhasePlaceholder
      title="WhatsApp Announcements"
      phase="Phase 3"
      ownerOnly
      description="Owner-only broadcast composer with audience filters (All, Active Last 30 Days, High Spenders), Meta Cloud API dispatch, and click-to-send queue."
    />
  );
}
