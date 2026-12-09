'use client';

import { formatCurrency } from '@/lib/utils';

export interface ReceiptData {
  cafeName: string;
  stationName: string;
  slotNumber: number;
  customerPhone: string;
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
  amountPaid: number;
  paymentMode: string;
  closedBy: string;
  currencySymbol: string;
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

export function Receipt({ data, onClose }: { data: ReceiptData; onClose: () => void }) {
  const sym = data.currencySymbol;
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
              Gaming ({formatCurrency(data.hourlyRate, sym)}/hr)
            </span>
            <span className="tabular-nums text-zinc-100">{formatCurrency(data.gamingCharge, sym)}</span>
          </div>
          {data.extraControllers > 0 && (
            <div className="flex justify-between">
              <span className="text-zinc-400">
                Controllers ×{data.extraControllers} ({formatCurrency(data.extraControllerRate, sym)}/hr)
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
          <div className="flex justify-between">
            <span className="text-zinc-400">Paid ({data.paymentMode})</span>
            <span className="tabular-nums text-zinc-100">{formatCurrency(data.amountPaid, sym)}</span>
          </div>
          {data.amountPaid < data.netPayable && (
            <div className="flex justify-between">
              <span className="text-zinc-400">Due</span>
              <span className="tabular-nums text-amber-300">
                {formatCurrency(data.netPayable - data.amountPaid, sym)}
              </span>
            </div>
          )}
        </div>

        <p className="mt-4 text-center text-[10px] text-zinc-500">
          Closed by {data.closedBy} · Thank you, visit again!
        </p>

        <div className="no-print mt-4 flex gap-2">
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
