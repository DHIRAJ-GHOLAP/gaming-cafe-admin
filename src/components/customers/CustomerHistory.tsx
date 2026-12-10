'use client';

import { useState } from 'react';
import Link from 'next/link';
import { formatCurrency } from '@/lib/utils';
import type { ReceiptData } from '@/components/floor/Receipt';

interface Props {
  customerName: string | null;
  customerPhone: string;
  token: string;
  receipts: (ReceiptData & { feedbackRating: number | null; feedbackComment: string | null })[];
}

function formatTime(iso: string) {
  return new Date(iso).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatDuration(sec: number) {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return `${h}h ${m}m`;
}

export default function CustomerHistory({
  customerName,
  customerPhone,
  token,
  receipts,
}: Props) {
  const [state, setState] = useState<
    Record<string, { rating: number | null; comment: string; submitted: boolean; error: string | null; busy: boolean }>
  >(() => {
    const init: Record<string, { rating: number | null; comment: string; submitted: boolean; error: string | null; busy: boolean }> = {};
    for (const r of receipts) {
      init[r.sessionId] = {
        rating: r.feedbackRating,
        comment: r.feedbackComment ?? '',
        submitted: r.feedbackRating !== null,
        error: null,
        busy: false,
      };
    }
    return init;
  });

  async function submit(sessionId: string) {
    const s = state[sessionId];
    if (!s || s.rating === null) return;
    setState((prev) => ({ ...prev, [sessionId]: { ...prev[sessionId], busy: true, error: null } }));
    try {
      const res = await fetch('/api/customer-feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token,
          sessionId,
          rating: s.rating,
          comment: s.comment.trim() || null,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setState((prev) => ({ ...prev, [sessionId]: { ...prev[sessionId], busy: false, error: data.error || 'Could not save.' } }));
        return;
      }
      setState((prev) => ({ ...prev, [sessionId]: { ...prev[sessionId], busy: false, submitted: true } }));
    } catch {
      setState((prev) => ({ ...prev, [sessionId]: { ...prev[sessionId], busy: false, error: 'Network error.' } }));
    }
  }

  return (
    <div className="min-h-screen bg-[#0b0b0d] text-zinc-100 p-4 sm:p-6">
      <div className="mx-auto max-w-2xl space-y-4">
        <div className="rounded-xl border border-[#1e1e22] bg-[#111114] p-5">
          <p className="text-lg font-semibold tracking-tight">
            {customerName || 'Guest'}
          </p>
          <p className="text-[11px] text-zinc-500">{customerPhone}</p>
          <p className="mt-1 text-[11px] text-zinc-400">
            Your play history · {receipts.length} visit{receipts.length === 1 ? '' : 's'}
          </p>
          <div className="mt-3">
            <Link
              href="/cafe"
              className="inline-flex items-center rounded-md border border-[#2a2a30] px-3 py-1.5 text-[11px] text-zinc-300 hover:bg-[#101013]"
            >
              Visit Multiverse Cafe homepage →
            </Link>
          </div>
        </div>

        {receipts.length === 0 && (
          <div className="rounded-xl border border-[#1e1e22] bg-[#111114] p-8 text-sm text-zinc-400 text-center">
            No completed visits yet.
          </div>
        )}

        {receipts.map((r) => {
          const s = state[r.sessionId];
          const sym = r.currencySymbol;
          return (
            <div key={r.sessionId} className="rounded-xl border border-[#1e1e22] bg-[#111114] p-5 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-zinc-100">
                    {r.stationName} · {r.games.length ? r.games.join(', ') : 'Gaming'}
                  </p>
                  <p className="text-[11px] text-zinc-500">
                    {formatTime(r.startedAt)} → {formatTime(r.endedAt)}
                  </p>
                  <p className="text-[11px] text-zinc-500">
                    Duration {formatDuration(r.durationSeconds)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-base font-semibold tabular-nums">
                    {formatCurrency(r.netPayable, sym)}
                  </p>
                  <p className="text-[10px] text-zinc-500">
                    Paid {formatCurrency(r.amountPaid, sym)}
                  </p>
                </div>
              </div>

              <div className="border-t border-dashed border-[#2a2a30] pt-2 text-[11px] space-y-1">
                <div className="flex justify-between text-zinc-400">
                  <span>Gaming ({formatCurrency(r.hourlyRate, sym)}/hr)</span>
                  <span className="tabular-nums text-zinc-200">{formatCurrency(r.gamingCharge, sym)}</span>
                </div>
                {(r.extraControllers > 0 || r.controllerCharge > 0) && (
                  <div className="flex justify-between text-zinc-400">
                    <span>Extra players{r.extraControllers > 0 ? ` ×${r.extraControllers}` : ''}</span>
                    <span className="tabular-nums text-zinc-200">{formatCurrency(r.controllerCharge, sym)}</span>
                  </div>
                )}
                {r.foodItems.length > 0 && (
                  <>
                    {r.foodItems.map((f, i) => (
                      <div key={i} className="flex justify-between text-zinc-400">
                        <span>{f.name} ×{f.qty}</span>
                        <span className="tabular-nums text-zinc-200">{formatCurrency(f.price * f.qty, sym)}</span>
                      </div>
                    ))}
                    <div className="flex justify-between text-zinc-400">
                      <span>Food subtotal</span>
                      <span className="tabular-nums text-zinc-200">{formatCurrency(r.foodSubtotal, sym)}</span>
                    </div>
                  </>
                )}
                {r.discountValue > 0 && (
                  <div className="flex justify-between text-emerald-300">
                    <span>Discount{r.discountReason ? ` — ${r.discountReason}` : ''}</span>
                    <span className="tabular-nums">-{formatCurrency(r.grossTotal - r.netPayable, sym)}</span>
                  </div>
                )}
              </div>

              <div className="border-t border-[#1e1e22] pt-3">
                {s?.submitted ? (
                  <p className="text-[11px] text-emerald-300">
                    Thanks for rating: {s.rating}/5{s.comment ? ` — "${s.comment}"` : ''}
                  </p>
                ) : (
                  <>
                    {s?.error && (
                      <p className="text-[11px] text-rose-300 mb-2">{s.error}</p>
                    )}
                    <p className="text-[10px] uppercase tracking-[0.12em] text-zinc-500 mb-1">
                      Rate this visit
                    </p>
                    <div className="flex gap-1 mb-2">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() =>
                            setState((prev) => ({
                              ...prev,
                              [r.sessionId]: { ...prev[r.sessionId], rating: n },
                            }))
                          }
                          className={`h-8 w-8 rounded-md text-sm ${
                            s?.rating !== null && (s?.rating ?? 0) >= n
                              ? 'bg-amber-500 text-zinc-950'
                              : 'bg-[#141418] text-zinc-400'
                          }`}
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                    <textarea
                      value={s?.comment ?? ''}
                      onChange={(e) =>
                        setState((prev) => ({
                          ...prev,
                          [r.sessionId]: { ...prev[r.sessionId], comment: e.target.value },
                        }))
                      }
                      placeholder="Optional comment"
                      className="w-full rounded-md border border-[#2a2a30] bg-[#0e0e10] px-2 py-1 text-[11px] text-zinc-100"
                      rows={2}
                    />
                    <button
                      type="button"
                      disabled={s?.rating === null || s?.busy}
                      onClick={() => submit(r.sessionId)}
                      className="mt-2 w-full rounded-md bg-zinc-800 px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-700 disabled:opacity-50"
                    >
                      {s?.busy ? 'Saving…' : 'Submit feedback'}
                    </button>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}