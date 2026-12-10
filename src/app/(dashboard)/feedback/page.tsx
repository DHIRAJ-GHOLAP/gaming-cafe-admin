import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { canAccessRoute, homeRouteFor } from '@/lib/permissions';
import type { Profile } from '@/types/database';

async function FeedbackContent() {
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
  if (!canAccessRoute(profile, '/feedback')) redirect(homeRouteFor(profile));

  const [{ data: feedback }, { data: customers }] = await Promise.all([
    supabase
      .from('feedback')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(200),
    supabase.from('customers').select('phone, name'),
  ]);

  const nameByPhone = new Map(
    (customers ?? []).map((c: { phone: string; name: string | null }) => [c.phone, c.name])
  );

  type Fb = {
    id: string;
    customer_phone: string | null;
    rating: number | null;
    comment: string | null;
    created_at: string;
  };

  return (
    <div className="space-y-4">
      <h1 className="text-lg font-medium tracking-tight text-zinc-100">
        Customer feedback
      </h1>
      {(feedback ?? []).length === 0 ? (
        <p className="text-sm text-zinc-500">No feedback yet.</p>
      ) : (
        <div className="rounded-xl border border-[#1e1e22] bg-[#0b0b0d]">
          {(feedback ?? []).map((f: Fb) => (
            <div
              key={f.id}
              className="border-b border-[#1e1e22] px-4 py-3 last:border-0"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-mono text-zinc-400">
                  {(f.customer_phone && nameByPhone.get(f.customer_phone)) || f.customer_phone || 'Guest'}
                </span>
                <span className="text-[11px] text-amber-300">
                  {Array.from({ length: f.rating ?? 0 }).map((_, i) => (
                    <span key={i}>{'\u2605'}</span>
                  ))}
                  {Array.from({ length: 5 - (f.rating ?? 0) }).map((_, i) => (
                    <span key={i}>{'\u2606'}</span>
                  ))}
                </span>
              </div>
              {f.comment && (
                <p className="mt-1 text-[12px] text-zinc-200">{f.comment}</p>
              )}
              <p className="mt-1 text-[10px] text-zinc-600">
                {new Date(f.created_at).toLocaleString('en-IN')}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function FeedbackPage() {
  return (
    <Suspense
      fallback={
        <div className="rounded-xl border border-zinc-800 bg-[#111114] p-8 text-sm text-zinc-400">
          Loading feedback...
        </div>
      }
    >
      <FeedbackContent />
    </Suspense>
  );
}
