import { createAdminClient } from '@/lib/supabase/admin';
import type { CafeSettings, Session, Station } from '@/types/database';

interface FeedbackRow {
  id: string;
  session_id: string | null;
  customer_phone: string | null;
  rating: number;
  comment: string | null;
  created_at: string;
}

interface CustomerRow {
  phone: string;
  name: string | null;
}

export default async function CafeHomePage() {
  const admin = createAdminClient();

  const [{ data: settings }, { data: feedback }, { data: sessions }, { data: stations }, { data: customers }] =
    await Promise.all([
      admin.from('cafe_settings').select('*').eq('id', 1).single<CafeSettings>(),
      admin
        .from('feedback')
        .select('id, session_id, customer_phone, rating, comment, created_at')
        .order('created_at', { ascending: false })
        .returns<FeedbackRow[]>(),
      admin.from('sessions').select('id, station_id, game_ids, started_at').returns<Session[]>(),
      admin.from('stations').select('id, name').returns<Station[]>(),
      admin.from('customers').select('phone, name').returns<CustomerRow[]>(),
    ]);

  const stationById = new Map((stations ?? []).map((s) => [s.id, s.name]));
  const sessionById = new Map((sessions ?? []).map((s) => [s.id, s]));
  const customerNameByPhone = new Map(
    (customers ?? []).map((c) => [c.phone, c.name])
  );

  const feedbackRows = (feedback ?? []) as FeedbackRow[];
  const total = feedbackRows.length;
  const avg =
    total > 0
      ? feedbackRows.reduce((sum, f) => sum + (Number(f.rating) || 0), 0) / total
      : 0;

  const cafeName = settings?.cafe_name ?? 'Multiverse Cafe';
  const mapsUrl = settings?.maps_url ?? null;
  const sym = settings?.currency_symbol ?? '₹';

  return (
    <div className="min-h-screen bg-[#0b0b0d] text-zinc-100">
      <div className="mx-auto max-w-3xl px-4 py-8 sm:py-12 space-y-8">
        {/* Hero */}
        <section className="rounded-2xl border border-[#1e1e22] bg-gradient-to-br from-[#141418] to-[#0b0b0d] p-6 sm:p-8 text-center space-y-3">
          <p className="text-[10px] uppercase tracking-[0.3em] text-zinc-500">
            Welcome to
          </p>
          <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight">
            {cafeName}
          </h1>
          <p className="text-sm text-zinc-400">
            Gaming cafe · Play, relax, repeat.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
            {mapsUrl && (
              <a
                href={mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-md bg-zinc-100 px-4 py-2 text-sm font-medium text-zinc-900 hover:bg-white"
              >
                Get directions
              </a>
            )}
            <a
              href="#feedback"
              className="rounded-md border border-[#2a2a30] px-4 py-2 text-sm text-zinc-300 hover:bg-[#101013]"
            >
              Read reviews
            </a>
          </div>
        </section>

        {/* Stats */}
        <section className="grid grid-cols-2 gap-3">
          <div className="rounded-xl border border-[#1e1e22] bg-[#111114] p-4 text-center">
            <p className="text-2xl font-semibold tabular-nums">
              {avg > 0 ? avg.toFixed(1) : '—'}
            </p>
            <p className="text-[11px] text-zinc-500">Average rating</p>
          </div>
          <div className="rounded-xl border border-[#1e1e22] bg-[#111114] p-4 text-center">
            <p className="text-2xl font-semibold tabular-nums">{total}</p>
            <p className="text-[11px] text-zinc-500">Reviews</p>
          </div>
        </section>

        {/* Feedback */}
        <section id="feedback" className="space-y-3">
          <h2 className="text-lg font-semibold tracking-tight">What players say</h2>
          {feedbackRows.length === 0 && (
            <div className="rounded-xl border border-[#1e1e22] bg-[#111114] p-8 text-sm text-zinc-400 text-center">
              No reviews yet. Be the first!
            </div>
          )}
          <div className="space-y-3">
            {feedbackRows.map((f) => {
              const session = f.session_id ? sessionById.get(f.session_id) : null;
              const stationName = session?.station_id
                ? stationById.get(session.station_id)
                : null;
              const name = f.customer_phone
                ? customerNameByPhone.get(f.customer_phone)
                : null;
              const phone = f.customer_phone
                ? `•••• ${String(f.customer_phone).slice(-4)}`
                : 'Guest';
              const displayName = name ? name : phone;
              return (
                <div
                  key={f.id}
                  className="rounded-xl border border-[#1e1e22] bg-[#111114] p-4 space-y-2"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <span className="text-amber-400 text-sm">
                        {'★'.repeat(Math.max(0, Math.min(5, Number(f.rating) || 0)))}
                        {'☆'.repeat(Math.max(0, 5 - (Number(f.rating) || 0)))}
                      </span>
                      <span className="text-[11px] text-zinc-500">{displayName}</span>
                    </div>
                    <span className="text-[10px] text-zinc-600">
                      {new Date(f.created_at).toLocaleDateString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </span>
                  </div>
                  {f.comment && (
                    <p className="text-sm text-zinc-300 leading-relaxed">
                      “{f.comment}”
                    </p>
                  )}
                  {(stationName || session?.started_at) && (
                    <p className="text-[10px] text-zinc-600">
                      {stationName ? stationName : ''}
                      {stationName && session?.started_at ? ' · ' : ''}
                      {session?.started_at
                        ? new Date(session.started_at).toLocaleDateString('en-IN', {
                            day: '2-digit',
                            month: 'short',
                          })
                        : ''}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        <footer className="text-center text-[10px] text-zinc-600 pt-4">
          {cafeName} · Thank you for playing
        </footer>
      </div>
    </div>
  );
}
