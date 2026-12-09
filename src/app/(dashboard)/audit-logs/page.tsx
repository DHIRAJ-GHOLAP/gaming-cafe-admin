import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { canAccessRoute, homeRouteFor } from '@/lib/permissions';
import { AuditLogViewer } from '@/components/audit/AuditLogViewer';
import type { AuditLog, Profile } from '@/types/database';

async function AuditLogsContent() {
  await connection();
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
  if (!canAccessRoute(profile, '/audit-logs')) redirect(homeRouteFor(profile));

  const [{ data: logs }, { data: actors }] = await Promise.all([
    supabase
      .from('audit_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(200)
      .returns<AuditLog[]>(),
    supabase
      .from('profiles')
      .select('id, full_name')
      .returns<{ id: string; full_name: string }[]>(),
  ]);

  return <AuditLogViewer logs={logs ?? []} actors={actors ?? []} />;
}

export default function AuditLogsPage() {
  return (
    <Suspense
      fallback={
        <div className="rounded-xl border border-zinc-800 bg-[#111114] p-8 text-sm text-zinc-400">
          Loading audit trail...
        </div>
      }
    >
      <AuditLogsContent />
    </Suspense>
  );
}
