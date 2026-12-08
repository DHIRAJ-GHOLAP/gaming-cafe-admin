import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { isOwner } from '@/lib/permissions';
import {
  FinanceManager,
  type FinanceSession,
} from '@/components/finance/FinanceManager';
import type {
  BalanceSheetItem,
  CafeSettings,
  Expense,
  PaymentSplit,
  Profile,
  Session,
} from '@/types/database';

async function FinanceContent() {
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
  if (!isOwner(profile)) redirect('/');

  const [{ data: sessions }, { data: expenses }, { data: balanceItems }, { data: settings }] =
    await Promise.all([
      supabase
        .from('sessions')
        .select(
          'id, final_total, amount_paid, gaming_subtotal, food_subtotal, payment_splits, actual_end_at, started_at, status'
        )
        .eq('status', 'completed')
        .returns<
          (Pick<
            Session,
            | 'id'
            | 'final_total'
            | 'amount_paid'
            | 'gaming_subtotal'
            | 'food_subtotal'
            | 'payment_splits'
            | 'actual_end_at'
            | 'started_at'
          >)[]
        >(),
      supabase
        .from('expenses')
        .select('*')
        .order('expense_date', { ascending: false })
        .returns<Expense[]>(),
      supabase.from('balance_sheet_items').select('*').returns<BalanceSheetItem[]>(),
      supabase
        .from('cafe_settings')
        .select('opening_cash_balance, opening_bank_balance, currency_symbol')
        .eq('id', 1)
        .single<
          Pick<
            CafeSettings,
            'opening_cash_balance' | 'opening_bank_balance' | 'currency_symbol'
          >
        >(),
    ]);

  const financeSessions: FinanceSession[] = (sessions ?? []).map((session) => ({
    id: session.id,
    final_total: Number(session.final_total || 0),
    amount_paid: Number(session.amount_paid || 0),
    gaming_subtotal: Number(session.gaming_subtotal || 0),
    food_subtotal: Number(session.food_subtotal || 0),
    payment_splits: (session.payment_splits ?? []) as PaymentSplit[],
    actual_end_at: session.actual_end_at,
    started_at: session.started_at,
  }));

  const now = new Date();
  const todayDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
    2,
    '0'
  )}-${String(now.getDate()).padStart(2, '0')}`;
  const currentMonth = todayDate.slice(0, 7);

  return (
    <FinanceManager
      sessions={financeSessions}
      initialExpenses={expenses ?? []}
      initialBalanceItems={balanceItems ?? []}
      openingCash={Number(settings?.opening_cash_balance ?? 0)}
      openingBank={Number(settings?.opening_bank_balance ?? 0)}
      currencySymbol={settings?.currency_symbol ?? '₹'}
      todayDate={todayDate}
      currentMonth={currentMonth}
    />
  );
}

export default function FinancePage() {
  return (
    <Suspense
      fallback={
        <div className="rounded-xl border border-zinc-800 bg-[#111114] p-8 text-sm text-zinc-400">
          Loading finance...
        </div>
      }
    >
      <FinanceContent />
    </Suspense>
  );
}
