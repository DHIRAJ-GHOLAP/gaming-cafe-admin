"use client";

import { useEffect } from "react";
import { computeCharges, formatDuration, formatMoney } from "@/lib/billing";
import type { CafeSettings, Session } from "@/types/database";

interface FoodOrder {
  id: string;
  item_name_snapshot: string;
  qty: number;
  unit_price_snapshot: number;
  line_total: number;
}

export function Receipt({
  session,
  station,
  gameTitles,
  foodOrders,
  settings,
}: {
  session: Session;
  station: { name: string; slot_number?: number; hourly_rate?: number } | null;
  gameTitles: string[];
  foodOrders: FoodOrder[];
  settings: CafeSettings;
}) {
  const symbol = settings.currency_symbol || "₹";
  const charges = computeCharges(session, Date.now());
  const started = new Date(session.started_at);
  const ended = session.actual_end_at ? new Date(session.actual_end_at) : null;
  const playedSeconds = session.actual_end_at
    ? Math.max(0, (Date.parse(session.actual_end_at) - Date.parse(session.started_at)) / 1000 - session.total_paused_seconds)
    : charges.hours * 3600;

  useEffect(() => {
    // auto-open print dialog on load
    const t = setTimeout(() => window.print(), 400);
    return () => clearTimeout(t);
  }, []);

  return (
    <div className="mx-auto max-w-md bg-white p-6 text-black print:p-0">
      <style>{`
        @media print {
          body { background: white; }
          .no-print { display: none !important; }
        }
      `}</style>
      <div className="no-print mb-4 flex justify-end">
        <button onClick={() => window.print()} className="rounded-md border border-gray-300 px-3 py-1.5 text-sm">
          Print
        </button>
      </div>

      <div className="text-center">
        <h1 className="text-xl font-bold">{settings.cafe_name}</h1>
        <p className="text-xs text-gray-500">Receipt</p>
      </div>

      <div className="mt-4 border-t border-dashed border-gray-300 pt-3 text-xs">
        <div className="flex justify-between">
          <span>Session</span>
          <span className="font-mono">{session.id.slice(0, 8)}</span>
        </div>
        <div className="flex justify-between">
          <span>Station</span>
          <span>{station?.name ?? "—"} {station?.slot_number ? `(#${station.slot_number})` : ""}</span>
        </div>
        <div className="flex justify-between">
          <span>Customer</span>
          <span>{session.customer_name || "Walk-in"}</span>
        </div>
        <div className="flex justify-between">
          <span>Phone</span>
          <span>{session.customer_phone}</span>
        </div>
        <div className="flex justify-between">
          <span>Started</span>
          <span>{started.toLocaleString("en-IN")}</span>
        </div>
        {ended ? (
          <div className="flex justify-between">
            <span>Ended</span>
            <span>{ended.toLocaleString("en-IN")}</span>
          </div>
        ) : null}
        <div className="flex justify-between">
          <span>Played</span>
          <span>{formatDuration(playedSeconds)}</span>
        </div>
      </div>

      {gameTitles.length ? (
        <div className="mt-3 border-t border-dashed border-gray-300 pt-3 text-xs">
          <p className="font-semibold">Games</p>
          <p>{gameTitles.join(", ")}</p>
        </div>
      ) : null}

      <div className="mt-3 border-t border-dashed border-gray-300 pt-3 text-xs">
        <p className="font-semibold">Charges</p>
        <div className="flex justify-between">
          <span>Gaming ({charges.hours.toFixed(2)} hr)</span>
          <span>{formatMoney(charges.gaming, symbol)}</span>
        </div>
        {charges.controllers > 0 ? (
          <div className="flex justify-between">
            <span>Extra controllers</span>
            <span>{formatMoney(charges.controllers, symbol)}</span>
          </div>
        ) : null}
      </div>

      {foodOrders.length ? (
        <div className="mt-3 border-t border-dashed border-gray-300 pt-3 text-xs">
          <p className="font-semibold">Food & beverages</p>
          {foodOrders.map((f) => (
            <div key={f.id} className="flex justify-between">
              <span>
                {f.item_name_snapshot} × {f.qty}
              </span>
              <span>{formatMoney(f.line_total, symbol)}</span>
            </div>
          ))}
          <div className="mt-1 flex justify-between font-semibold">
            <span>Food subtotal</span>
            <span>{formatMoney(charges.food, symbol)}</span>
          </div>
        </div>
      ) : charges.food > 0 ? (
        <div className="mt-3 border-t border-dashed border-gray-300 pt-3 text-xs">
          <div className="flex justify-between">
            <span>Food subtotal</span>
            <span>{formatMoney(charges.food, symbol)}</span>
          </div>
        </div>
      ) : null}

      <div className="mt-3 border-t border-dashed border-gray-300 pt-3 text-xs">
        <div className="flex justify-between">
          <span>Gross</span>
          <span>{formatMoney(charges.gross, symbol)}</span>
        </div>
        {charges.discount > 0 ? (
          <div className="flex justify-between text-green-700">
            <span>Discount</span>
            <span>-{formatMoney(charges.discount, symbol)}</span>
          </div>
        ) : null}
        <div className="mt-1 flex justify-between text-base font-bold">
          <span>Total</span>
          <span>{formatMoney(charges.net, symbol)}</span>
        </div>
        <div className="flex justify-between">
          <span>Paid</span>
          <span>{formatMoney(session.amount_paid, symbol)}</span>
        </div>
        {session.group_id ? (
          <p className="mt-1 text-[10px] text-gray-500">
            Paid as part of group {session.group_id}
          </p>
        ) : null}
      </div>

      <p className="mt-4 text-center text-[10px] text-gray-400">Thank you for playing!</p>
    </div>
  );
}
