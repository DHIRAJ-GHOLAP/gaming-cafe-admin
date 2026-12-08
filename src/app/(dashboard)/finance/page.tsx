import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { isOwner } from '@/lib/permissions';
import { PhasePlaceholder } from '@/components/layout/PhasePlaceholder';
import type { Profile } from '@/types/database';

export default async function FinancePage() {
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
      title="Mini Finance (P&L, Expenses & Balance Sheet)"
      phase="Phase 4"
      ownerOnly
      description="Owner-only P&L breakdown, expense ledger (Cash vs UPI/Bank), auto-synced Cash/Bank/Receivables balance sheet, and CSV/PDF export."
    />
  );
}
