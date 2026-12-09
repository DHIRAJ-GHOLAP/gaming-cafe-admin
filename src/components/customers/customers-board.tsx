"use client";

import { useState } from "react";
import { Search, Receipt } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatMoney } from "@/lib/billing";
import type { Customer, Profile, Session } from "@/types/database";

// settings passed via prop? We'll fetch symbol default
const RANK_TIERS = [
  { label: "Bronze", at: 7, color: "border-orange-400/40 bg-orange-400/10 text-orange-200" },
  { label: "Silver", at: 20, color: "border-zinc-300/40 bg-zinc-300/10 text-zinc-200" },
  { label: "Gold", at: 50, color: "border-amber-400/40 bg-amber-400/10 text-amber-200" },
];

function rankFor(visits: number): { label: string; color: string; next: number | null; at: number } | null {
  const tier = [...RANK_TIERS].reverse().find((t) => visits >= t.at);
  if (!tier) {
    return { label: "New", color: "border-zinc-700 text-zinc-400", next: 7, at: 0 };
  }
  const nextTier = RANK_TIERS.find((t) => t.at > visits);
  return { label: tier.label, color: tier.color, next: nextTier?.at ?? null, at: tier.at };
}

export function CustomersBoard({
  customers,
  stations,
  sessionsByPhone,
  demo,
  profile,
}: {
  customers: Customer[];
  stations: { id: string; name: string }[];
  sessionsByPhone: Record<string, Session[]>;
  demo: boolean;
  profile: Profile;
}) {
  const stationName = new Map(stations.map((s) => [s.id, s.name]));
  const [q, setQ] = useState("");
  const filtered = customers.filter((c) => {
    const term = q.toLowerCase();
    return (
      !term ||
      c.phone.includes(term) ||
      (c.name ?? "").toLowerCase().includes(term)
    );
  });

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold tracking-tight">Customers</h2>
        <div className="relative">
          <Search className="absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search phone or name"
            className="rounded-md border border-border bg-background pl-7 pr-3 py-1.5 text-sm"
          />
        </div>
      </div>

      <p className="text-[10px] uppercase tracking-[0.14em] text-zinc-500">
        Ranks: Bronze 7 · Silver 20 · Gold 50 visits
      </p>
      <div className="space-y-4">
        {filtered.map((c) => {
          const sessions = sessionsByPhone[c.phone] ?? [];
          return (
            <div key={c.phone} className="rounded-lg border border-border bg-card p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-semibold">{c.name || "Walk-in"}</p>
                  <p className="num text-xs text-zinc-500">{c.phone}</p>
                </div>
                                  <div className="flex items-center gap-2">
                  {(() => {
                    const r = rankFor(sessions.length);
                    return r ? (
                      <span className={`rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${r.color}`} title={r.next ? `${r.next - sessions.length} visits to next rank` : "Top rank"}>
                        {r.label} {sessions.length}{r.next ? ` / ${r.next}` : ""}
                      </span>
                    ) : null;
                  })()}
                  <span className="text-[10px] uppercase tracking-wider text-zinc-500">
                    {sessions.length} visit{sessions.length === 1 ? "" : "s"}
                  </span>
                </div>
              </div>
              {sessions.length ? (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="text-zinc-500">
                      <tr>
                        <th className="px-2 py-1 text-left">Station</th>
                        <th className="px-2 py-1 text-left">Started</th>
                        <th className="px-2 py-1 text-left">Status</th>
                        <th className="px-2 py-1 text-right">Total</th>
                        <th className="px-2 py-1 text-right">Receipt</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sessions.map((s) => (
                        <tr key={s.id} className="border-t border-border/60">
                          <td className="px-2 py-1">{stationName.get(s.station_id) ?? s.station_id.slice(0, 6)}</td>
                          <td className="px-2 py-1">{new Date(s.started_at).toLocaleString("en-IN")}</td>
                          <td className="px-2 py-1">{s.status}</td>
                          <td className="px-2 py-1 text-right num">{formatMoney(s.final_total || 0, "₹")}</td>
                          <td className="px-2 py-1 text-right">
                            <a
                              href={`/receipt/${s.id}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-zinc-300 hover:text-white"
                            >
                              <Receipt className="h-3 w-3" /> Print again
                            </a>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="mt-2 text-xs text-zinc-500">No sessions yet.</p>
              )}
            </div>
          );
        })}
        {filtered.length === 0 ? (
          <p className="text-xs text-zinc-500">No customers found.</p>
        ) : null}
      </div>
    </div>
  );
}
