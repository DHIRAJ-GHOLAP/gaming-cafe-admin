'use client';

import { useMemo, useState } from 'react';
import { cn, formatCurrency } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import { createClient } from '@/lib/supabase/client';
import { Receipt, type ReceiptData } from '@/components/floor/Receipt';
import type { LoyaltyTier } from '@/lib/loyalty';
import type { SessionStatus } from '@/types/database';

export interface CustomerHistoryEntry {
  id: string;
  station: string;
  startedAt: string;
  endedAt: string | null;
  status: SessionStatus;
  total: number;
  paid: number;
  /** Saved bill of a closed session, rebuilt on the server. */
  receipt: ReceiptData | null;
}

export interface CustomerRow {
  phone: string;
  name: string | null;
  notes: string | null;
  visits: number;
  seconds: number;
  spend: number;
  dues: number;
  active: boolean;
  loyaltyTier: LoyaltyTier;
  loyaltyPoints: number;
  freeMinutes: number;
  lastVisitAt: string | null;
  history: CustomerHistoryEntry[];
}

interface CustomerDirectoryProps {
  rows: CustomerRow[];
  currencySymbol: string;
}

function formatHours(totalSeconds: number): string {
  if (totalSeconds <= 0) return '0m';
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.round((totalSeconds % 3600) / 60);
  return hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
}

function formatDate(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: '2-digit',
  });
}

export function CustomerDirectory({ rows, currencySymbol }: CustomerDirectoryProps) {
  const supabase = useMemo(() => createClient(), []);
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);

  async function handleRefund(entry: CustomerHistoryEntry) {
    const amt = window.prompt('Refund amount (0 for none):', '0');
    if (amt === null) return;
    const reason = window.prompt('Refund reason:', '') ?? '';
    const { data: userData } = await supabase.auth.getUser();
    await supabase
      .from('sessions')
      .update({
        refund_amount: Number(amt) || 0,
        refund_reason: reason.trim() || null,
        refunded_at: new Date().toISOString(),
        refunded_by: userData.user?.id ?? null,
      })
      .eq('id', entry.id);
    await supabase.from('audit_logs').insert({
      actor_id: userData.user?.id ?? null,
      action: 'session.refund',
      entity_table: 'sessions',
      entity_id: entry.id,
      old_value: { refund_amount: 0 },
      new_value: { refund_amount: Number(amt) || 0, reason: reason.trim() || null },
    });
    window.location.reload();
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (row) =>
        row.phone.includes(q) || (row.name ?? '').toLowerCase().includes(q)
    );
  }, [rows, query]);

  const totals = useMemo(
    () => ({
      customers: rows.length,
      dues: rows.reduce((sum, row) => sum + row.dues, 0),
      spend: rows.reduce((sum, row) => sum + row.spend, 0),
    }),
    [rows]
  );

  return (
    <div className="space-y-6">
      {receipt && <Receipt data={receipt} onClose={() => setReceipt(null)} />}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1">
          <h1 className="text-lg font-medium tracking-tight text-zinc-100">
            Customers
          </h1>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-zinc-500">
            <span>
              <span className="tabular-nums text-zinc-300">{totals.customers}</span>{' '}
              on file
            </span>
            <span>
              <span className="tabular-nums text-zinc-300">
                {formatCurrency(totals.spend, currencySymbol)}
              </span>{' '}
              lifetime
            </span>
            <span>
              <span className="tabular-nums text-zinc-300">
                {formatCurrency(totals.dues, currencySymbol)}
              </span>{' '}
              dues
            </span>
          </div>
        </div>
        <div className="w-full sm:w-64">
          <Input
            placeholder="Search phone or name"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[#1e1e22] p-12 text-center text-sm text-zinc-500">
          {rows.length === 0
            ? 'No customers yet. They are created when you start a session.'
            : 'No customer matches that search.'}
        </div>
      ) : (
        <div className="rounded-xl border border-[#1e1e22] bg-[#0b0b0d] overflow-hidden">
          <div className="hidden md:grid grid-cols-[minmax(0,2fr)_repeat(4,minmax(0,1fr))] gap-3 border-b border-[#1e1e22] px-4 py-2 text-[10px] uppercase tracking-[0.14em] text-zinc-600">
            <span>Customer</span>
            <span className="text-right">Visits</span>
            <span className="text-right">Hours</span>
            <span className="text-right">Spend</span>
            <span className="text-right">Dues</span>
          </div>

          {filtered.map((row) => {
            const isOpen = expanded === row.phone;
            return (
              <div key={row.phone} className="border-b border-[#1e1e22] last:border-0">
                <button
                  type="button"
                  onClick={() => setExpanded(isOpen ? null : row.phone)}
                  className="w-full grid grid-cols-2 md:grid-cols-[minmax(0,2fr)_repeat(4,minmax(0,1fr))] gap-3 px-4 py-3 text-left transition-colors hover:bg-[#101013] cursor-pointer"
                >
                  <span className="min-w-0">
                    <span className="flex items-center gap-2">
                      <span className="text-sm text-zinc-100 truncate">
                        {row.name || 'Guest'}
                      </span>
                      {row.active && (
                        <span className="flex items-center gap-1 text-[10px] uppercase tracking-[0.14em] text-emerald-300">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                          On floor
                        </span>
                      )}
                      <span
                        className={cn(
                          'text-[10px] uppercase tracking-[0.12em] px-1.5 py-0.5 rounded border',
                          row.loyaltyTier === 'Gold'
                            ? 'border-amber-500/40 text-amber-300'
                            : row.loyaltyTier === 'Silver'
                              ? 'border-zinc-400/40 text-zinc-300'
                              : row.loyaltyTier === 'Bronze'
                                ? 'border-orange-700/40 text-orange-400'
                                : 'border-zinc-700/40 text-zinc-500'
                        )}
                        title={`${row.visits} visits · ${row.loyaltyPoints} points · ${row.freeMinutes} free min`}
                      >
                        {row.loyaltyTier} · {row.visits}
                      </span>
                    </span>
                    <span className="block font-mono text-[11px] tabular-nums text-zinc-500">
                      {row.phone}
                    </span>
                  </span>
                  <span className="text-right font-mono text-[12px] tabular-nums text-zinc-300">
                    {row.visits}
                  </span>
                  <span className="text-right font-mono text-[12px] tabular-nums text-zinc-300">
                    {formatHours(row.seconds)}
                  </span>
                  <span className="text-right font-mono text-[12px] tabular-nums text-zinc-300">
                    {formatCurrency(row.spend, currencySymbol)}
                  </span>
                  <span
                    className={cn(
                      'text-right font-mono text-[12px] tabular-nums',
                      row.dues > 0 ? 'text-amber-300' : 'text-zinc-500'
                    )}
                  >
                    {row.dues > 0
                      ? formatCurrency(row.dues, currencySymbol)
                      : '—'}
                  </span>
                </button>

                {isOpen && (
                  <div className="px-4 pb-4">
                    <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-zinc-500">
                      <span>Last visit {formatDate(row.lastVisitAt)}</span>
                      {row.notes && <span className="truncate">{row.notes}</span>}
                    </div>
                    {row.history.length === 0 ? (
                      <p className="text-[11px] text-zinc-600">
                        No sessions recorded yet.
                      </p>
                    ) : (
                      <div className="space-y-1">
                        {row.history.map((entry) => (
                          <div
                            key={entry.id}
                            onClick={() => entry.receipt && setReceipt(entry.receipt)}
                            className={cn(
                              'flex flex-wrap items-center justify-between gap-2 border-t border-[#1e1e22] py-1.5 text-[11px]',
                              entry.receipt &&
                                'cursor-pointer hover:bg-[#101013]'
                            )}
                          >
                            <span className="text-zinc-400">
                              {entry.station}
                              <span className="ml-2 text-zinc-600">
                                {formatDate(entry.startedAt)}
                              </span>
                            </span>
                            <span className="flex items-center gap-3">
                              <span className="uppercase tracking-[0.12em] text-[9px] text-zinc-600">
                                {entry.status}
                              </span>
                              <span className="font-mono tabular-nums text-zinc-300">
                                {formatCurrency(entry.total, currencySymbol)}
                              </span>
                              {entry.total - entry.paid > 0 && (
                                <span className="font-mono tabular-nums text-amber-300">
                                  {formatCurrency(
                                    entry.total - entry.paid,
                                    currencySymbol
                                  )}{' '}
                                  due
                                </span>
                              )}
                              {entry.receipt && (
                                <span className="text-[10px] text-zinc-500">
                                  Receipt
                                </span>
                              )}
                              {entry.status === 'completed' && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleRefund(entry);
                                  }}
                                  className="text-[10px] text-zinc-500 hover:text-rose-300 cursor-pointer"
                                >
                                  Refund
                                </button>
                              )}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
