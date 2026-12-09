'use client';

import { useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { cn, formatCurrency } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input, Label, Select } from '@/components/ui/input';
import type {
  BalanceSheetEntryType,
  BalanceSheetItem,
  Expense,
  ExpensePaymentMode,
  PaymentSplit,
} from '@/types/database';

export interface FinanceSession {
  id: string;
  final_total: number;
  amount_paid: number;
  gaming_subtotal: number;
  food_subtotal: number;
  payment_splits: PaymentSplit[];
  actual_end_at: string | null;
  started_at: string;
}

interface FinanceManagerProps {
  sessions: FinanceSession[];
  initialExpenses: Expense[];
  initialBalanceItems: BalanceSheetItem[];
  openingCash: number;
  openingBank: number;
  currencySymbol: string;
  todayDate: string;
  currentMonth: string;
}

const EXPENSE_CATEGORIES = [
  'Rent',
  'Electricity',
  'Internet',
  'Salary',
  'Restock',
  'Maintenance',
  'Marketing',
  'Other',
];

function monthRange(month: string): { start: number; end: number } {
  const [year, mon] = month.split('-').map(Number);
  const start = new Date(year, mon - 1, 1).getTime();
  const end = new Date(year, mon, 1).getTime();
  return { start, end };
}

function inMonth(iso: string, month: string): boolean {
  const { start, end } = monthRange(month);
  const t = new Date(iso).getTime();
  return t >= start && t < end;
}

function toCsv(rows: (string | number)[][]): string {
  return rows
    .map((row) =>
      row
        .map((cell) => {
          let text = String(cell ?? '');
          // Neutralise spreadsheet formulas so exported cells cannot execute.
          if (typeof cell === 'string' && /^[=+\-@\t\r]/.test(text)) {
            text = `'${text}`;
          }
          return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
        })
        .join(',')
    )
    .join('\n');
}

function downloadCsv(filename: string, csv: string) {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function FinanceManager({
  sessions,
  initialExpenses,
  initialBalanceItems,
  openingCash,
  openingBank,
  currencySymbol,
  todayDate,
  currentMonth,
}: FinanceManagerProps) {
  const supabase = useMemo(() => createClient(), []);
  const [month, setMonth] = useState(currentMonth);
  const [expenses, setExpenses] = useState<Expense[]>(initialExpenses);
  const [balanceItems, setBalanceItems] =
    useState<BalanceSheetItem[]>(initialBalanceItems);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [expenseDate, setExpenseDate] = useState(todayDate);
  const [expenseCategory, setExpenseCategory] = useState('Rent');
  const [expenseDescription, setExpenseDescription] = useState('');
  const [expenseAmount, setExpenseAmount] = useState('');
  const [expenseMode, setExpenseMode] = useState<ExpensePaymentMode>('cash');

  const [entryType, setEntryType] = useState<BalanceSheetEntryType>('asset');
  const [entryLabel, setEntryLabel] = useState('');
  const [entryAmount, setEntryAmount] = useState('');

  const [countedCash, setCountedCash] = useState('');
  const [cashNote, setCashNote] = useState('');
  const [cashSaving, setCashSaving] = useState(false);
  const [savedCountedCash, setSavedCountedCash] = useState<number | null>(null);

  const expectedCashToday = useMemo(() => {
    return sessions.reduce((sum, s) => {
      if (!s.actual_end_at) return sum;
      const d = new Date(s.actual_end_at);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      if (key !== todayDate) return sum;
      const cash = (s.payment_splits ?? [])
        .filter((p) => p.mode === 'cash')
        .reduce((a, p) => a + Number(p.amount || 0), 0);
      return sum + cash;
    }, 0);
  }, [sessions, todayDate]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from('cash_counts')
        .select('counted_cash')
        .eq('count_date', todayDate)
        .maybeSingle();
      if (cancelled) return;
      if (data) {
        setSavedCountedCash(Number(data.counted_cash));
        setCountedCash(String(data.counted_cash));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [supabase, todayDate]);

  const monthlySessions = useMemo(
    () =>
      sessions.filter((s) => inMonth(s.actual_end_at ?? s.started_at, month)),
    [sessions, month]
  );

  const monthlyExpenses = useMemo(
    () => expenses.filter((e) => inMonth(e.expense_date, month)),
    [expenses, month]
  );

  const revenue = monthlySessions.reduce(
    (sum, s) => sum + Number(s.final_total || 0),
    0
  );
  const foodRevenue = monthlySessions.reduce(
    (sum, s) => sum + Number(s.food_subtotal || 0),
    0
  );
  const gamingRevenue = revenue - foodRevenue;

  const cashRevenue = monthlySessions.reduce(
    (sum, s) =>
      sum +
      (s.payment_splits ?? [])
        .filter((split) => split.mode === 'cash')
        .reduce((inner, split) => inner + Number(split.amount || 0), 0),
    0
  );
  const bankRevenue = monthlySessions.reduce(
    (sum, s) =>
      sum +
      (s.payment_splits ?? [])
        .filter((split) => split.mode === 'upi' || split.mode === 'card')
        .reduce((inner, split) => inner + Number(split.amount || 0), 0),
    0
  );

  const cashExpenses = monthlyExpenses
    .filter((e) => e.payment_mode === 'cash')
    .reduce((sum, e) => sum + Number(e.amount || 0), 0);
  const bankExpenses = monthlyExpenses
    .filter((e) => e.payment_mode === 'upi_bank')
    .reduce((sum, e) => sum + Number(e.amount || 0), 0);
  const totalExpenses = cashExpenses + bankExpenses;
  const netProfit = revenue - totalExpenses;

  // Balance sheet is cumulative: opening balances plus everything recorded.
  const lifetimeCashIn = sessions.reduce(
    (sum, s) =>
      sum +
      (s.payment_splits ?? [])
        .filter((split) => split.mode === 'cash')
        .reduce((inner, split) => inner + Number(split.amount || 0), 0),
    0
  );
  const lifetimeBankIn = sessions.reduce(
    (sum, s) =>
      sum +
      (s.payment_splits ?? [])
        .filter((split) => split.mode === 'upi' || split.mode === 'card')
        .reduce((inner, split) => inner + Number(split.amount || 0), 0),
    0
  );
  const lifetimeCashOut = expenses
    .filter((e) => e.payment_mode === 'cash')
    .reduce((sum, e) => sum + Number(e.amount || 0), 0);
  const lifetimeBankOut = expenses
    .filter((e) => e.payment_mode === 'upi_bank')
    .reduce((sum, e) => sum + Number(e.amount || 0), 0);
  const receivables = sessions.reduce(
    (sum, s) =>
      sum + Math.max(0, Number(s.final_total || 0) - Number(s.amount_paid || 0)),
    0
  );

  const cashInHand = openingCash + lifetimeCashIn - lifetimeCashOut;
  const bankBalance = openingBank + lifetimeBankIn - lifetimeBankOut;

  const manualTotals = useMemo(() => {
    const totals: Record<BalanceSheetEntryType, number> = {
      asset: 0,
      liability: 0,
      equity: 0,
    };
    for (const item of balanceItems) {
      totals[item.entry_type] += Number(item.amount || 0);
    }
    return totals;
  }, [balanceItems]);

  async function handleAddExpense(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const amount = Number(expenseAmount);
    if (!expenseDescription.trim() || !Number.isFinite(amount) || amount <= 0) {
      setError('Add a description and an amount above zero.');
      return;
    }

    setBusy(true);
    try {
      const { data: userData } = await supabase.auth.getUser();
      const { data, error: insertError } = await supabase
        .from('expenses')
        .insert({
          expense_date: expenseDate,
          category: expenseCategory,
          description: expenseDescription.trim(),
          amount,
          payment_mode: expenseMode,
          created_by: userData.user?.id ?? null,
        })
        .select('*')
        .single();
      if (insertError) throw new Error(insertError.message);
      if (data) setExpenses((prev) => [data as Expense, ...prev]);
      setExpenseDescription('');
      setExpenseAmount('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the expense.');
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteExpense(expense: Expense) {
    setBusy(true);
    try {
      const { error: deleteError } = await supabase
        .from('expenses')
        .delete()
        .eq('id', expense.id);
      if (deleteError) throw new Error(deleteError.message);
      setExpenses((prev) => prev.filter((e) => e.id !== expense.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete the expense.');
    } finally {
      setBusy(false);
    }
  }

  async function handleAddBalanceItem(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const amount = Number(entryAmount);
    if (!entryLabel.trim() || !Number.isFinite(amount)) {
      setError('Add a label and an amount.');
      return;
    }

    setBusy(true);
    try {
      const { data, error: insertError } = await supabase
        .from('balance_sheet_items')
        .insert({ entry_type: entryType, label: entryLabel.trim(), amount })
        .select('*')
        .single();
      if (insertError) throw new Error(insertError.message);
      if (data) setBalanceItems((prev) => [...prev, data as BalanceSheetItem]);
      setEntryLabel('');
      setEntryAmount('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the entry.');
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteBalanceItem(item: BalanceSheetItem) {
    setBusy(true);
    try {
      const { error: deleteError } = await supabase
        .from('balance_sheet_items')
        .delete()
        .eq('id', item.id);
      if (deleteError) throw new Error(deleteError.message);
      setBalanceItems((prev) => prev.filter((i) => i.id !== item.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete the entry.');
    } finally {
      setBusy(false);
    }
  }

  function exportMonthCsv() {
    const rows: (string | number)[][] = [
      ['Month', month],
      ['Gaming revenue', gamingRevenue],
      ['Food revenue', foodRevenue],
      ['Total revenue', revenue],
      ['Cash revenue', cashRevenue],
      ['UPI/Bank revenue', bankRevenue],
      ['Expenses', totalExpenses],
      ['Net profit', netProfit],
      [],
      ['Date', 'Category', 'Description', 'Amount', 'Mode'],
      ...monthlyExpenses.map((e) => [
        e.expense_date,
        e.category,
        e.description,
        Number(e.amount),
        e.payment_mode,
      ]),
      [],
      ['Cash in hand', cashInHand],
      ['Bank balance', bankBalance],
      ['Receivables', receivables],
    ];
    downloadCsv(`multiverse-pnl-${month}.csv`, toCsv(rows));
  }

  async function handleSaveCashCount() {
    setCashSaving(true);
    setError(null);
    try {
      const { data: userData } = await supabase.auth.getUser();
      const { error: upsertError } = await supabase.from('cash_counts').upsert(
        {
          count_date: todayDate,
          expected_cash: expectedCashToday,
          counted_cash: Number(countedCash) || 0,
          note: cashNote.trim() || null,
          counted_by: userData.user?.id ?? null,
        },
        { onConflict: 'count_date' }
      );
      if (upsertError) throw new Error(upsertError.message);
      setSavedCountedCash(Number(countedCash) || 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save cash count.');
    } finally {
      setCashSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-[#1e1e22] bg-[#0b0b0d] p-4 space-y-3">
        <h2 className="text-sm font-medium text-zinc-200">Cash reconciliation (today)</h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-[12px]">
          <div>
            <p className="text-zinc-500">Expected cash</p>
            <p className="font-mono tabular-nums text-zinc-100">
              {formatCurrency(expectedCashToday, currencySymbol)}
            </p>
          </div>
          <div>
            <p className="text-zinc-500">Counted cash</p>
            <p className="font-mono tabular-nums text-zinc-100">
              {savedCountedCash !== null
                ? formatCurrency(savedCountedCash, currencySymbol)
                : '—'}
            </p>
          </div>
          <div>
            <p className="text-zinc-500">Variance</p>
            <p
              className={cn(
                'font-mono tabular-nums',
                savedCountedCash !== null &&
                  Math.abs(savedCountedCash - expectedCashToday) > 0.01
                  ? 'text-rose-300'
                  : 'text-emerald-300'
              )}
            >
              {savedCountedCash !== null
                ? formatCurrency(savedCountedCash - expectedCashToday, currencySymbol)
                : '—'}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <div className="space-y-1">
            <label className="text-[10px] uppercase tracking-[0.12em] text-zinc-500">
              Counted amount
            </label>
            <input
              type="number"
              min={0}
              value={countedCash}
              onChange={(e) => setCountedCash(e.target.value)}
              className="w-32 rounded-md border border-[#2a2a30] bg-[#0e0e10] px-2 py-1 text-sm text-zinc-100 tabular-nums"
            />
          </div>
          <div className="space-y-1 flex-1 min-w-[120px]">
            <label className="text-[10px] uppercase tracking-[0.12em] text-zinc-500">
              Note
            </label>
            <input
              type="text"
              value={cashNote}
              onChange={(e) => setCashNote(e.target.value)}
              className="w-full rounded-md border border-[#2a2a30] bg-[#0e0e10] px-2 py-1 text-sm text-zinc-100"
            />
          </div>
          <button
            type="button"
            disabled={cashSaving}
            onClick={handleSaveCashCount}
            className="rounded-md bg-emerald-500 px-3 py-1.5 text-sm font-medium text-zinc-950 hover:bg-emerald-400 disabled:opacity-50 cursor-pointer"
          >
            {cashSaving ? 'Saving…' : 'Save count'}
          </button>
        </div>
      </section>

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1">
          <h1 className="text-lg font-medium tracking-tight text-zinc-100">
            Finance
          </h1>
          <p className="text-[11px] text-zinc-500">
            Owner only · cash vs UPI/bank
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="w-40"
          />
          <Button type="button" variant="outline" size="sm" onClick={exportMonthCsv}>
            Export CSV
          </Button>
        </div>
      </div>

      {error && (
        <p className="rounded-md border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-300">
          {error}
        </p>
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: 'Revenue', value: revenue },
          { label: 'Expenses', value: totalExpenses },
          { label: 'Net profit', value: netProfit },
          { label: 'Receivables', value: receivables },
        ].map((tile) => (
          <div
            key={tile.label}
            className="rounded-lg border border-[#1e1e22] bg-[#0e0e10] p-4"
          >
            <p className="text-[10px] uppercase tracking-[0.14em] text-zinc-500">
              {tile.label}
            </p>
            <p
              className={cn(
                'mt-1 font-mono text-xl tabular-nums',
                tile.label === 'Net profit' && tile.value < 0
                  ? 'text-rose-300'
                  : 'text-zinc-50'
              )}
            >
              {formatCurrency(tile.value, currencySymbol)}
            </p>
          </div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-[#1e1e22] bg-[#0b0b0d] p-4">
          <h2 className="text-[10px] uppercase tracking-[0.14em] text-zinc-500">
            P&amp;L · {month}
          </h2>
          <div className="mt-3 space-y-1.5 text-[12px]">
            {[
              ['Gaming', gamingRevenue],
              ['Food', foodRevenue],
              ['Total revenue', revenue],
              ['Cash received', cashRevenue],
              ['UPI/Bank received', bankRevenue],
              ['Cash expenses', -cashExpenses],
              ['UPI/Bank expenses', -bankExpenses],
            ].map(([label, value]) => (
              <div key={String(label)} className="flex justify-between">
                <span className="text-zinc-500">{label}</span>
                <span className="font-mono tabular-nums text-zinc-300">
                  {formatCurrency(Number(value), currencySymbol)}
                </span>
              </div>
            ))}
            <div className="flex justify-between border-t border-[#1e1e22] pt-1.5">
              <span className="text-zinc-400">Net</span>
              <span
                className={cn(
                  'font-mono tabular-nums',
                  netProfit < 0 ? 'text-rose-300' : 'text-zinc-100'
                )}
              >
                {formatCurrency(netProfit, currencySymbol)}
              </span>
            </div>
            <p className="pt-2 text-[10px] text-zinc-600 tabular-nums">
              {monthlySessions.length} sessions · {monthlyExpenses.length} expense
              entries
            </p>
          </div>
        </section>

        <section className="rounded-xl border border-[#1e1e22] bg-[#0b0b0d] p-4">
          <h2 className="text-[10px] uppercase tracking-[0.14em] text-zinc-500">
            Balance sheet · all time
          </h2>
          <div className="mt-3 space-y-1.5 text-[12px]">
            {[
              ['Opening cash', openingCash],
              ['Opening bank', openingBank],
              ['Cash in hand', cashInHand],
              ['Bank balance', bankBalance],
              ['Receivables', receivables],
              ['Manual assets', manualTotals.asset],
              ['Manual liabilities', manualTotals.liability],
              ['Manual equity', manualTotals.equity],
            ].map(([label, value]) => (
              <div key={String(label)} className="flex justify-between">
                <span className="text-zinc-500">{label}</span>
                <span className="font-mono tabular-nums text-zinc-300">
                  {formatCurrency(Number(value), currencySymbol)}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      <section className="rounded-xl border border-[#1e1e22] bg-[#0b0b0d]">
        <div className="border-b border-[#1e1e22] px-4 py-2 text-[10px] uppercase tracking-[0.14em] text-zinc-600">
          Expenses · {month}
        </div>

        <form
          onSubmit={handleAddExpense}
          className="grid gap-2 border-b border-[#1e1e22] p-4 sm:grid-cols-2 lg:grid-cols-6"
        >
          <div className="space-y-1.5">
            <Label htmlFor="e-date">Date</Label>
            <Input
              id="e-date"
              type="date"
              value={expenseDate}
              onChange={(e) => setExpenseDate(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="e-cat">Category</Label>
            <Select
              id="e-cat"
              value={expenseCategory}
              onChange={(e) => setExpenseCategory(e.target.value)}
            >
              {EXPENSE_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1.5 lg:col-span-2">
            <Label htmlFor="e-desc">Description</Label>
            <Input
              id="e-desc"
              placeholder="Electricity bill"
              value={expenseDescription}
              onChange={(e) => setExpenseDescription(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="e-amount">Amount</Label>
            <Input
              id="e-amount"
              inputMode="decimal"
              value={expenseAmount}
              onChange={(e) => setExpenseAmount(e.target.value)}
              className="font-mono tabular-nums"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="e-mode">Paid by</Label>
            <Select
              id="e-mode"
              value={expenseMode}
              onChange={(e) => setExpenseMode(e.target.value as ExpensePaymentMode)}
            >
              <option value="cash">Cash</option>
              <option value="upi_bank">UPI/Bank</option>
            </Select>
          </div>
          <div className="sm:col-span-2 lg:col-span-6">
            <Button type="submit" size="sm" disabled={busy}>
              Add expense
            </Button>
          </div>
        </form>

        {monthlyExpenses.length === 0 ? (
          <p className="px-4 py-6 text-[12px] text-zinc-600">
            No expenses recorded for {month}.
          </p>
        ) : (
          monthlyExpenses.map((expense) => (
            <div
              key={expense.id}
              className="flex items-center justify-between gap-3 border-b border-[#1e1e22] px-4 py-2 text-[12px] last:border-0"
            >
              <span className="min-w-0">
                <span className="block truncate text-zinc-200">
                  {expense.description}
                </span>
                <span className="block text-[10px] text-zinc-600">
                  {expense.expense_date} · {expense.category} ·{' '}
                  {expense.payment_mode === 'cash' ? 'Cash' : 'UPI/Bank'}
                </span>
              </span>
              <span className="flex items-center gap-3">
                <span className="font-mono tabular-nums text-zinc-300">
                  {formatCurrency(Number(expense.amount), currencySymbol)}
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleDeleteExpense(expense)}
                  className="text-[10px] text-zinc-600 hover:text-rose-300 cursor-pointer disabled:opacity-50"
                >
                  remove
                </button>
              </span>
            </div>
          ))
        )}
      </section>

      <section className="rounded-xl border border-[#1e1e22] bg-[#0b0b0d]">
        <div className="border-b border-[#1e1e22] px-4 py-2 text-[10px] uppercase tracking-[0.14em] text-zinc-600">
          Manual balance sheet items
        </div>

        <form
          onSubmit={handleAddBalanceItem}
          className="grid gap-2 border-b border-[#1e1e22] p-4 sm:grid-cols-2 lg:grid-cols-4"
        >
          <div className="space-y-1.5">
            <Label htmlFor="b-type">Type</Label>
            <Select
              id="b-type"
              value={entryType}
              onChange={(e) => setEntryType(e.target.value as BalanceSheetEntryType)}
            >
              <option value="asset">Asset</option>
              <option value="liability">Liability</option>
              <option value="equity">Equity</option>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="b-label">Label</Label>
            <Input
              id="b-label"
              placeholder="Loan from bank"
              value={entryLabel}
              onChange={(e) => setEntryLabel(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="b-amount">Amount</Label>
            <Input
              id="b-amount"
              inputMode="decimal"
              value={entryAmount}
              onChange={(e) => setEntryAmount(e.target.value)}
              className="font-mono tabular-nums"
            />
          </div>
          <div className="flex items-end">
            <Button type="submit" size="sm" disabled={busy} className="w-full">
              Add item
            </Button>
          </div>
        </form>

        {balanceItems.length === 0 ? (
          <p className="px-4 py-6 text-[12px] text-zinc-600">
            No manual entries. Cash, bank and receivables are calculated
            automatically.
          </p>
        ) : (
          balanceItems.map((item) => (
            <div
              key={item.id}
              className="flex items-center justify-between gap-3 border-b border-[#1e1e22] px-4 py-2 text-[12px] last:border-0"
            >
              <span className="min-w-0">
                <span className="block truncate text-zinc-200">{item.label}</span>
                <span className="block text-[10px] uppercase tracking-[0.12em] text-zinc-600">
                  {item.entry_type}
                </span>
              </span>
              <span className="flex items-center gap-3">
                <span className="font-mono tabular-nums text-zinc-300">
                  {formatCurrency(Number(item.amount), currencySymbol)}
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleDeleteBalanceItem(item)}
                  className="text-[10px] text-zinc-600 hover:text-rose-300 cursor-pointer disabled:opacity-50"
                >
                  remove
                </button>
              </span>
            </div>
          ))
        )}
      </section>
    </div>
  );
}
