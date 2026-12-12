'use client';

import { useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { buildWhatsAppLink } from '@/lib/whatsapp';
import { cn, formatCurrency } from '@/lib/utils';

export interface ReceiptData {
  sessionId: string;
  customerPhone: string;
  cafeName: string;
  stationName: string;
  slotNumber: number;
  customerName: string | null;
  games: string[];
  startedAt: string;
  endedAt: string;
  durationSeconds: number;
  hourlyRate: number;
  gamingCharge: number;
  controllerCharge: number;
  extraControllers: number;
  extraControllerRate: number;
  foodItems: { name: string; qty: number; price: number }[];
  foodSubtotal: number;
  discountType: string | null;
  discountValue: number;
  discountReason: string | null;
  grossTotal: number;
  netPayable: number;
  /** Advance collected at booking time, deducted from the bill. */
  advancePaid?: number;
  advanceMode?: string | null;
  /** Amount collected at the counter now. */
  amountPaid: number;
  paymentMode: string;
  closedBy: string;
  currencySymbol: string;
  gstNumber: string | null;
  gstRate: number;
  historyUrl?: string | null;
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

export function buildReceiptMessage(data: ReceiptData) {
  const sym = data.currencySymbol;
  const lines = [
    `*${data.cafeName}* — Receipt`,
    `Station: ${data.stationName} (#${String(data.slotNumber).padStart(2, '0')})`,
    `Customer: ${data.customerName || 'Guest'}`,
    `Games: ${data.games.length ? data.games.join(', ') : '—'}`,
    `Start: ${formatTime(data.startedAt)}`,
    `End: ${formatTime(data.endedAt)}`,
    `Duration: ${formatDuration(data.durationSeconds)}`,
    '',
  ];
  lines.push(
    `Base session (${formatCurrency(data.hourlyRate, sym)}/hr): ${formatCurrency(data.gamingCharge, sym)}`
  );
  if (data.extraControllers > 0 || data.controllerCharge > 0) {
    lines.push(
      `Extra players${data.extraControllers > 0 ? ` ×${data.extraControllers}` : ''}: ${formatCurrency(
        data.controllerCharge,
        sym
      )}`
    );
  }
  for (const f of data.foodItems) {
    lines.push(`${f.name} ×${f.qty}: ${formatCurrency(f.price * f.qty, sym)}`);
  }
  lines.push(`Gross total: ${formatCurrency(data.grossTotal, sym)}`);
  if (data.discountValue > 0) {
    lines.push(
      `Discount${data.discountReason ? ` (${data.discountReason})` : ''}: -${formatCurrency(
        data.grossTotal - data.netPayable,
        sym
      )}`
    );
  }
  lines.push(`*Net payable: ${formatCurrency(data.netPayable, sym)}*`);
  const advancePaid = Math.max(0, data.advancePaid ?? 0);
  if (advancePaid > 0) {
    lines.push(
      `Advance paid${data.advanceMode ? ` (${data.advanceMode})` : ''}: -${formatCurrency(
        advancePaid,
        sym
      )}`
    );
  }
  lines.push(`Paid now (${data.paymentMode}): ${formatCurrency(data.amountPaid, sym)}`);
  const dueNow = Math.max(0, data.netPayable - advancePaid - data.amountPaid);
  if (dueNow > 0) {
    lines.push(`Due: ${formatCurrency(dueNow, sym)}`);
  }
  if (data.gstNumber) {
    lines.push(`GSTIN: ${data.gstNumber}`);
  }
  if (data.historyUrl) {
    lines.push('', `View your play history & rate us: ${data.historyUrl}`);
  }
  lines.push('', 'Thank you, visit again!');
  return lines.join('\n');
}

export function Receipt({ data, onClose }: { data: ReceiptData; onClose: () => void }) {
  const supabase = useMemo(() => createClient(), []);
  const [rating, setRating] = useState<number | null>(null);
  const [comment, setComment] = useState('');
  const [sent, setSent] = useState(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [waState, setWaState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [waError, setWaError] = useState<string | null>(null);
  const sym = data.currencySymbol;

  async function sendWhatsApp() {
    const dataForMessage =
      data.historyUrl && data.historyUrl.startsWith('/')
        ? { ...data, historyUrl: `${window.location.origin}${data.historyUrl}` }
        : data;
    const message = buildReceiptMessage(dataForMessage);
    const link = buildWhatsAppLink(data.customerPhone, message);
    setWaState('sending');
    setWaError(null);
    try {
      const res = await fetch('/api/whatsapp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: data.customerPhone, message }),
      });
      const result = (await res.json().catch(() => ({}))) as {
        sent?: boolean;
        fallback?: boolean;
        error?: string;
      };
      if (result.sent) {
        setWaState('sent');
        return;
      }
      // No Cloud API credentials, or the staff member is not an owner:
      // open WhatsApp with the receipt text ready to send.
      window.open(link, '_blank', 'noopener,noreferrer');
      setWaState('idle');
      if (!result.fallback) setWaError(result.error || null);
    } catch {
      window.open(link, '_blank', 'noopener,noreferrer');
      setWaState('idle');
    }
  }

  async function submitFeedback() {
    if (rating === null) return;
    setFeedbackError(null);
    const { error } = await supabase.from('feedback').insert({
      session_id: data.sessionId,
      customer_phone: data.customerPhone,
      rating,
      comment: comment.trim() || null,
    });
    if (error) {
      setFeedbackError(error.message);
      return;
    }
    setSent(true);
  }
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 no-print">
      <div className="receipt-print w-full max-w-sm rounded-xl border border-[#1e1e22] bg-[#0b0b0d] p-5 text-zinc-100">
        <div className="text-center">
          <p className="text-lg font-semibold tracking-tight">{data.cafeName}</p>
          <p className="text-[10px] uppercase tracking-[0.2em] text-zinc-500">Receipt</p>
        </div>

        <div className="mt-4 space-y-1 text-[11px] text-zinc-300">
          <div className="flex justify-between">
            <span>Station</span>
            <span className="text-zinc-100">
              {data.stationName} (#{String(data.slotNumber).padStart(2, '0')})
            </span>
          </div>
          <div className="flex justify-between">
            <span>Customer</span>
            <span className="text-zinc-100">
              {data.customerName || 'Guest'} · {data.customerPhone}
            </span>
          </div>
          <div className="flex justify-between">
            <span>Games</span>
            <span className="text-zinc-100">{data.games.length ? data.games.join(', ') : '—'}</span>
          </div>
          <div className="flex justify-between">
            <span>Start</span>
            <span className="text-zinc-100">{formatTime(data.startedAt)}</span>
          </div>
          <div className="flex justify-between">
            <span>End</span>
            <span className="text-zinc-100">{formatTime(data.endedAt)}</span>
          </div>
          <div className="flex justify-between">
            <span>Duration</span>
            <span className="text-zinc-100 tabular-nums">{formatDuration(data.durationSeconds)}</span>
          </div>
        </div>

        <div className="mt-4 border-t border-dashed border-[#2a2a30] pt-3 text-[11px]">
          <div className="flex justify-between">
            <span className="text-zinc-400">
              Base session ({formatCurrency(data.hourlyRate, sym)}/hr)
            </span>
            <span className="tabular-nums text-zinc-100">{formatCurrency(data.gamingCharge, sym)}</span>
          </div>
          {(data.extraControllers > 0 || data.controllerCharge > 0) && (
            <div className="flex justify-between">
              <span className="text-zinc-400">
                Extra players{data.extraControllers > 0 ? ` ×${data.extraControllers}` : ''} (
                {formatCurrency(data.extraControllerRate, sym)}/hr)
              </span>
              <span className="tabular-nums text-zinc-100">{formatCurrency(data.controllerCharge, sym)}</span>
            </div>
          )}
          {data.foodItems.length > 0 && (
            <div className="mt-2 space-y-1 border-t border-dashed border-[#2a2a30] pt-2">
              {data.foodItems.map((f, i) => (
                <div key={i} className="flex justify-between">
                  <span className="text-zinc-400">
                    {f.name} ×{f.qty}
                  </span>
                  <span className="tabular-nums text-zinc-100">{formatCurrency(f.price * f.qty, sym)}</span>
                </div>
              ))}
              <div className="flex justify-between">
                <span className="text-zinc-400">Food subtotal</span>
                <span className="tabular-nums text-zinc-100">{formatCurrency(data.foodSubtotal, sym)}</span>
              </div>
            </div>
          )}
          <div className="mt-2 flex justify-between border-t border-dashed border-[#2a2a30] pt-2">
            <span className="text-zinc-400">Gross total</span>
            <span className="tabular-nums text-zinc-100">{formatCurrency(data.grossTotal, sym)}</span>
          </div>
          {data.discountValue > 0 && (
            <div className="flex justify-between">
              <span className="text-zinc-400">
                Discount {data.discountType === 'percent' ? `(${data.discountValue}%)` : ''}
                {data.discountReason ? ` — ${data.discountReason}` : ''}
              </span>
              <span className="tabular-nums text-emerald-300">
                -{formatCurrency(data.grossTotal - data.netPayable, sym)}
              </span>
            </div>
          )}
          <div className="mt-2 flex justify-between border-t border-[#2a2a30] pt-2 text-base font-semibold">
            <span>Net payable</span>
            <span className="tabular-nums">{formatCurrency(data.netPayable, sym)}</span>
          </div>
          {(data.advancePaid ?? 0) > 0 && (
            <div className="flex justify-between">
              <span className="text-zinc-400">
                Advance paid{data.advanceMode ? ` (${data.advanceMode})` : ''}
              </span>
              <span className="tabular-nums text-emerald-300">
                -{formatCurrency(data.advancePaid ?? 0, sym)}
              </span>
            </div>
          )}
          <div className="flex justify-between">
            <span className="text-zinc-400">Paid now ({data.paymentMode})</span>
            <span className="tabular-nums text-zinc-100">{formatCurrency(data.amountPaid, sym)}</span>
          </div>
          {data.netPayable - (data.advancePaid ?? 0) - data.amountPaid > 0 && (
            <div className="flex justify-between">
              <span className="text-zinc-400">Due</span>
              <span className="tabular-nums text-amber-300">
                {formatCurrency(
                  data.netPayable - (data.advancePaid ?? 0) - data.amountPaid,
                  sym
                )}
              </span>
            </div>
          )}
        </div>

        {data.gstNumber && (
          <p className="mt-2 text-center text-[10px] text-zinc-500">
            GSTIN: {data.gstNumber}
            {data.gstRate > 0 ? ` · GST ${data.gstRate}% included` : ''}
          </p>
        )}

        <p className="mt-4 text-center text-[10px] text-zinc-500">
          Closed by {data.closedBy} · Thank you, visit again!
        </p>

        <div className="no-print mt-4 space-y-2 border-t border-[#1e1e22] pt-3">
          {sent ? (
            <p className="text-[11px] text-emerald-300 text-center">
              Thanks for your feedback!
            </p>
          ) : (
            <>
              {feedbackError && (
                <p className="text-[11px] text-rose-300 text-center">
                  {feedbackError}
                </p>
              )}
              <p className="text-[10px] uppercase tracking-[0.12em] text-zinc-500 text-center">
                Rate your visit
              </p>
              <div className="flex justify-center gap-1">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setRating(n)}
                    className={cn(
                      'h-7 w-7 rounded-md text-sm',
                      rating !== null && n <= rating
                        ? 'bg-amber-500 text-zinc-950'
                        : 'bg-[#141418] text-zinc-400'
                    )}
                  >
                    {n}
                  </button>
                ))}
              </div>
              <textarea
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Optional comment"
                className="w-full rounded-md border border-[#2a2a30] bg-[#0e0e10] px-2 py-1 text-[11px] text-zinc-100"
                rows={2}
              />
              <button
                type="button"
                disabled={rating === null}
                onClick={submitFeedback}
                className="w-full rounded-md bg-zinc-800 px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-700 disabled:opacity-50 cursor-pointer"
              >
                Submit feedback
              </button>
            </>
          )}
        </div>

        <div className="no-print mt-4 space-y-2">
          <button
            type="button"
            disabled={waState === 'sending'}
            onClick={sendWhatsApp}
            className="w-full rounded-md bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-500 disabled:opacity-50 cursor-pointer"
          >
            {waState === 'sending'
              ? 'Sending…'
              : waState === 'sent'
                ? 'Receipt sent on WhatsApp'
                : 'Send receipt on WhatsApp'}
          </button>
          {waError && (
            <p className="text-[10px] text-amber-300 text-center">
              {waError} Opened WhatsApp instead.
            </p>
          )}
        </div>

        <div className="no-print mt-2 flex gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="flex-1 rounded-md bg-zinc-100 px-3 py-2 text-sm font-medium text-zinc-900 hover:bg-white"
          >
            Print
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-md border border-[#2a2a30] px-3 py-2 text-sm text-zinc-300 hover:bg-[#101013]"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
