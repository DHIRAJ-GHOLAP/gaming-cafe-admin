"use client";

import { useState } from "react";
import { Search, Receipt } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatMoney } from "@/lib/billing";
import type { Customer, Profile, Session } from "@/types/database";

// settings passed via prop? We'll fetch symbol default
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
                <span className="text-[10px] uppercase tracking-wider text-zinc-500">
                  {sessions.length} session{sessions.length === 1 ? "" : "s"}
                </span>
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
