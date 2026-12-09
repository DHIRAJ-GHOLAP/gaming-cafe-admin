import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import {
  CustomerDirectory,
  type CustomerRow,
} from '@/components/customers/CustomerDirectory';
import type {
  CafeSettings,
  Customer,
  Session,
  Station,
} from '@/types/database';

function sessionSeconds(session: Session): number {
  const startMs = new Date(session.started_at).getTime();
  const endMs = session.actual_end_at
    ? new Date(session.actual_end_at).getTime()
    : session.paused_at
      ? new Date(session.paused_at).getTime()
      : Date.now();
  return Math.max(
    0,
    Math.floor((endMs - startMs) / 1000) -
      Math.max(0, Number(session.total_paused_seconds) || 0)
  );
}

async function CustomersContent() {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  const [{ data: customers }, { data: sessions }, { data: stations }, { data: settings }] =
    await Promise.all([
      supabase.from('customers').select('*').returns<Customer[]>(),
      supabase.from('sessions').select('*').returns<Session[]>(),
      supabase.from('stations').select('*').returns<Station[]>(),
      supabase
        .from('cafe_settings')
        .select('currency_symbol')
        .eq('id', 1)
        .single<Pick<CafeSettings, 'currency_symbol'>>(),
    ]);

  const stationNames = new Map((stations ?? []).map((s) => [s.id, s.name]));
  const sessionsByPhone = new Map<string, Session[]>();

  for (const session of sessions ?? []) {
    const list = sessionsByPhone.get(session.customer_phone) ?? [];
    list.push(session);
    sessionsByPhone.set(session.customer_phone, list);
  }

  const rows: CustomerRow[] = (customers ?? []).map((customer) => {
    const history = [...(sessionsByPhone.get(customer.phone) ?? [])].sort(
      (a, b) =>
        new Date(b.started_at).getTime() - new Date(a.started_at).getTime()
    );
    const closed = history.filter((s) => s.status === 'completed');
    const spend = closed.reduce(
      (sum, s) => sum + Number(s.final_total || 0),
      0
    );
    const paid = closed.reduce((sum, s) => sum + Number(s.amount_paid || 0), 0);

    return {
      phone: customer.phone,
      name: customer.name,
      notes: customer.notes,
      visits: closed.length,
      seconds: closed.reduce((sum, s) => sum + sessionSeconds(s), 0),
      spend,
      dues: Math.max(0, Math.round(spend - paid)),
      loyaltyTier:
        closed.length >= 10 ? 'Gold' : closed.length >= 3 ? 'Silver' : 'Bronze',
      loyaltyPoints: Math.floor(spend / 10),
      active: history.some((s) => s.status === 'active' || s.status === 'paused'),
      lastVisitAt: history[0]?.started_at ?? null,
      history: history.slice(0, 20).map((s) => ({
        id: s.id,
        station: stationNames.get(s.station_id) ?? 'Station',
        startedAt: s.started_at,
        endedAt: s.actual_end_at,
        status: s.status,
        total: Number(s.final_total || 0),
        paid: Number(s.amount_paid || 0),
      })),
    };
  });

  rows.sort((a, b) =>
    (b.lastVisitAt ?? '').localeCompare(a.lastVisitAt ?? '')
  );

  return (
    <CustomerDirectory
      rows={rows}
      currencySymbol={settings?.currency_symbol ?? '₹'}
    />
  );
}

export default function CustomersPage() {
  return (
    <Suspense
      fallback={
        <div className="rounded-xl border border-zinc-800 bg-[#111114] p-8 text-sm text-zinc-400">
          Loading customer directory...
        </div>
      }
    >
      <CustomersContent />
    </Suspense>
  );
}
