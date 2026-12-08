import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { isOwner } from '@/lib/permissions';
import { PhasePlaceholder } from '@/components/layout/PhasePlaceholder';
import type { Profile } from '@/types/database';

export default async function AuditLogsPage() {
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
      title="Audit Logs"
      phase="Phase 4"
      ownerOnly
      description="Immutable Owner-only timeline of manual rate overrides, applied discounts, and post-close bill edits."
    />
  );
}
