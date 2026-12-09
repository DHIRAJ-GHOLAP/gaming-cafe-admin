"use client";

import { useState, useTransition, useMemo } from "react";
import { useRouter } from "next/navigation";
import { Plus, Receipt, X, Users } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatMoney, formatDuration, computeCharges, parseTs } from "@/lib/billing";
import { startSession, closeSession, addFood, extendSession } from "@/app/(dashboard)/sessions/actions";
import type { CafeSettings, Customer, Game, MenuItem, Session, Station, Profile } from "@/types/database";

const GROUP_WINDOW_MS = 3 * 60 * 1000;

export function SessionsBoard({
  settings,
  stations,
  sessions,
  games,
  menu,
  customers = [],
  demo,
  profile,
}: {
  settings: CafeSettings;
  stations: Station[];
  sessions: Session[];
  games: Game[];
  menu: MenuItem[];
  customers?: Customer[];
  demo: boolean;
  profile: Profile;
}) {
  const router = useRouter();
  const symbol = settings.currency_symbol || "₹";
  const [startOpen, setStartOpen] = useState(false);
  const [startPhone, setStartPhone] = useState("");
  const [startName, setStartName] = useState("");
  const [customerHint, setCustomerHint] = useState<string | null>(null);
  const [closing, setClosing] = useState<Session | null>(null);
  const [extending, setExtending] = useState<Session | null>(null);
  const [pending, startTransition] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);

  const active = sessions.filter((s) => s.status === "active" || s.status === "paused");
  const completed = sessions.filter((s) => s.status === "completed").slice(0, 30);

  const stationById = useMemo(() => new Map(stations.map((s) => [s.id, s])), [stations]);
  const gameTitle = useMemo(() => new Map(games.map((g) => [g.id, g.title])), [games]);

  const emptyStations = stations.filter((st) => !active.some((s) => s.station_id === st.id));

  const fetchCustomerByPhone = (phone: string) => {
    const c = customers.find((x) => x.phone === phone.trim());
    if (c) {
      if (!startName.trim()) setStartName(c.name ?? "");
      const visits = sessions.filter((s) => s.customer_phone === phone.trim()).length;
      setCustomerHint(`Existing customer${visits ? ` · ${visits} visit${visits === 1 ? "" : "s"}` : ""}`);
    } else {
      setCustomerHint(null);
    }
  };

  // group candidates for a session being closed
  const groupCandidates = (s: Session) =>
    active.filter((o) => o.id !== s.id && o.station_id !== s.station_id).filter((o) => {
      const a = parseTs(s.started_at);
      const b = parseTs(o.started_at);
      if (a === null || b === null) return false;
      return Math.abs(a - b) <= GROUP_WINDOW_MS;
    });

  const onStart = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(async () => {
      const res = await startSession({} as never, fd);
      if (res?.error) setMsg(res.error);
      else {
        setMsg(res?.ok ?? "Started");
        setStartOpen(false);
        setStartPhone("");
        setStartName("");
        router.refresh();
      }
    });
  };

  const onClose = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!closing) return;
    const fd = new FormData(e.currentTarget);
    fd.set("session_id", closing.id);
    startTransition(async () => {
      const res = await closeSession({} as never, fd);
      if (res?.error) setMsg(res.error);
      else {
        setMsg(res?.ok ?? "Closed");
        setClosing(null);
        router.refresh();
      }
    });
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold tracking-tight">Sessions & Billing</h2>
        <button
          onClick={() => { setStartPhone(""); setStartName(""); setCustomerHint(null); setStartOpen(true); }}
          className="inline-flex items-center gap-1.5 rounded-md bg-emerald-500/20 px-3 py-1.5 text-sm text-emerald-300 hover:bg-emerald-500/30"
        >
          <Plus className="h-4 w-4" /> Start session
        </button>
      </div>

      {msg ? <p className="text-xs text-zinc-400">{msg}</p> : null}

      <section className="space-y-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-500">
          Active ({active.length})
        </h3>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {active.map((s) => {
            const st = stationById.get(s.station_id);
            const charges = computeCharges(s, Date.now());
            const candidates = groupCandidates(s);
            return (
              <div key={s.id} className="rounded-lg border border-border bg-card p-4">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-semibold">{st?.name ?? "Station"}</p>
                  <span className="text-[10px] uppercase tracking-wider text-zinc-500">{s.status}</span>
                </div>
                <p className="mt-1 text-xs text-zinc-400">
                  {s.customer_name || "Walk-in"} · {s.customer_phone}
                </p>
                <p className="mt-2 num text-2xl font-semibold">{formatMoney(charges.net, symbol)}</p>
                <p className="text-[10px] text-zinc-500">running bill</p>
                <p className="mt-1 text-[10px] text-zinc-500">{s.player_count ?? 1} player(s)</p>
                <div className="mt-3 flex gap-2">
                  <button
                    onClick={() => setClosing(s)}
                    className="rounded-md border border-rose-500/40 px-2.5 py-1 text-xs text-rose-300 hover:bg-rose-500/10"
                  >
                    Close / Pay
                  </button>
                  <button
                    onClick={() => setExtending(s)}
                    className="rounded-md border border-sky-500/40 px-2.5 py-1 text-xs text-sky-300 hover:bg-sky-500/10"
                  >
                    Extend
                  </button>
                  <a
                    href={`/receipt/${s.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1 text-xs text-zinc-300 hover:bg-accent"
                  >
                    <Receipt className="h-3 w-3" /> Receipt
                  </a>
                </div>
                {candidates.length ? (
                  <p className="mt-2 flex items-center gap-1 text-[10px] text-amber-300">
                    <Users className="h-3 w-3" /> {candidates.length} session(s) started within 3 min — group option available at payment
                  </p>
                ) : null}
              </div>
            );
          })}
          {active.length === 0 ? (
            <p className="text-xs text-zinc-500">No active sessions.</p>
          ) : null}
        </div>
      </section>

      <section className="space-y-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-500">
          Recent closed ({completed.length})
        </h3>
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-xs">
            <thead className="bg-card/60 text-zinc-500">
              <tr>
                <th className="px-3 py-2 text-left">Station</th>
                <th className="px-3 py-2 text-left">Customer</th>
                <th className="px-3 py-2 text-left">Started</th>
                <th className="px-3 py-2 text-right">Total</th>
                <th className="px-3 py-2 text-right">Paid</th>
                <th className="px-3 py-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {completed.map((s) => {
                const st = stationById.get(s.station_id);
                return (
                  <tr key={s.id} className="border-t border-border/60">
                    <td className="px-3 py-2">{st?.name ?? "—"}</td>
                    <td className="px-3 py-2">{s.customer_name || s.customer_phone}</td>
                    <td className="px-3 py-2">{new Date(s.started_at).toLocaleString("en-IN")}</td>
                    <td className="px-3 py-2 text-right num">{formatMoney(s.final_total, symbol)}</td>
                    <td className="px-3 py-2 text-right num">{formatMoney(s.amount_paid, symbol)}</td>
                    <td className="px-3 py-2 text-right">
                      <a href={`/receipt/${s.id}`} target="_blank" rel="noopener noreferrer" className="text-zinc-300 hover:text-white">
                        Receipt
                      </a>
                    </td>
                  </tr>
                );
              })}
              {completed.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3 py-4 text-center text-zinc-500">
                    No closed sessions.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>

      {/* Start modal */}
      {startOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-lg rounded-lg border border-border bg-card p-5">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold">Start session</h3>
              <button onClick={() => setStartOpen(false)} className="text-zinc-500 hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={onStart} className="space-y-3">
              <div>
                <label className="text-xs text-zinc-400">Station</label>
                <select name="station_id" required className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm">
                  {emptyStations.map((st) => (
                    <option key={st.id} value={st.id}>
                      #{st.slot_number} {st.name} — {formatMoney(st.hourly_rate, symbol)}/hr
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-zinc-400">Customer phone</label>
                  <input
                    name="customer_phone"
                    required
                    value={startPhone}
                    onChange={(e) => setStartPhone(e.target.value)}
                    onBlur={() => fetchCustomerByPhone(startPhone)}
                    className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm"
                  />
                  {customerHint ? (
                    <p className="mt-1 text-[10px] text-emerald-300">{customerHint}</p>
                  ) : null}
                </div>
                <div>
                  <label className="text-xs text-zinc-400">Customer name</label>
                  <input
                    name="customer_name"
                    value={startName}
                    onChange={(e) => setStartName(e.target.value)}
                    className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="text-xs text-zinc-400">Games</label>
                <div className="mt-1 flex flex-wrap gap-2">
                  {games.map((g) => (
                    <label key={g.id} className="flex items-center gap-1.5 text-xs">
                      <input type="checkbox" name="game_ids" value={g.id} />
                      {g.title}
                    </label>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="text-xs text-zinc-400">Players</label>
                  <select name="player_count" defaultValue="1" className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm">
                    <option value="1">1 (single)</option>
                    <option value="2">2</option>
                    <option value="3">3</option>
                    <option value="4">4</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs text-zinc-400">Extra controllers</label>
                  <input name="extra_controllers" type="number" min={0} defaultValue={0} className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm" />
                </div>
                <div>
                  <label className="text-xs text-zinc-400">Expected minutes (optional)</label>
                  <input name="expected_minutes" type="number" min={0} className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm" />
                </div>
              </div>
              <div>
                <label className="text-xs text-zinc-400">Notes</label>
                <input name="notes" className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setStartOpen(false)} className="rounded-md border border-border px-3 py-1.5 text-xs">
                  Cancel
                </button>
                <button type="submit" disabled={pending} className="rounded-md bg-emerald-500/20 px-3 py-1.5 text-xs text-emerald-300 hover:bg-emerald-500/30 disabled:opacity-50">
                  {pending ? "Starting…" : "Start"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Close modal */}
      {extending ? (
        <ExtendModal
          session={extending}
          pending={pending}
          onSubmit={(e) => {
            e.preventDefault();
            if (!extending) return;
            const fd = new FormData(e.currentTarget);
            fd.set("session_id", extending.id);
            startTransition(async () => {
              const res = await extendSession({} as never, fd);
              if (res?.error) setMsg(res.error);
              else {
                setMsg(res?.ok ?? "Extended");
                setExtending(null);
                router.refresh();
              }
            });
          }}
          onCancel={() => setExtending(null)}
        />
      ) : null}

      {closing ? (
        <CloseModal
          session={closing}
          candidates={groupCandidates(closing)}
          stations={stations}
          symbol={symbol}
          pending={pending}
          onSubmit={onClose}
          onCancel={() => setClosing(null)}
        />
      ) : null}
    </div>
  );
}

function ExtendModal({
  session,
  pending,
  onSubmit,
  onCancel,
}: {
  session: Session;
  pending: boolean;
  onSubmit: (e: React.FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="w-full max-w-sm rounded-lg border border-border bg-card p-5">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-semibold">Extend session</h3>
          <button onClick={onCancel} className="text-zinc-500 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>
        <form onSubmit={onSubmit} className="space-y-3">
          <input type="hidden" name="session_id" value={session.id} />
          <div>
            <label className="text-xs text-zinc-400">Extra minutes</label>
            <input name="extra_minutes" type="number" min={1} defaultValue={30} className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onCancel} className="rounded-md border border-border px-3 py-1.5 text-xs">
              Cancel
            </button>
            <button type="submit" disabled={pending} className="rounded-md bg-sky-500/20 px-3 py-1.5 text-xs text-sky-300 hover:bg-sky-500/30 disabled:opacity-50">
              {pending ? "Extending…" : "Extend"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function CloseModal({
  session,
  candidates,
  stations,
  symbol,
  pending,
  onSubmit,
  onCancel,
}: {
  session: Session;
  candidates: Session[];
  stations: Station[];
  symbol: string;
  pending: boolean;
  onSubmit: (e: React.FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
}) {
  const [group, setGroup] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const station = stations.find((s) => s.id === session.station_id);
  const charges = computeCharges(session, Date.now());

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="w-full max-w-lg rounded-lg border border-border bg-card p-5">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-semibold">Close session — {station?.name}</h3>
          <button onClick={onCancel} className="text-zinc-500 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>
        <form onSubmit={onSubmit} className="space-y-3">
          <input type="hidden" name="session_id" value={session.id} />
          <div className="rounded-md border border-border/60 bg-background/40 p-3 text-xs">
            <div className="flex justify-between">
              <span>Running bill</span>
              <span className="num font-semibold">{formatMoney(charges.net, symbol)}</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-zinc-400">Discount type</label>
              <select name="discount_type" defaultValue="flat" className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm">
                <option value="flat">Flat</option>
                <option value="percent">Percent</option>
              </select>
            </div>
            <div>
              <label className="text-xs text-zinc-400">Discount value</label>
              <input name="discount_value" type="number" min={0} defaultValue={0} className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm" />
            </div>
          </div>
          <div>
            <label className="text-xs text-zinc-400">Discount reason (required if discount)</label>
            <input name="discount_reason" className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm" />
          </div>
          <div>
            <label className="text-xs text-zinc-400">Payment mode</label>
            <select name="payment_mode" defaultValue="cash" className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm">
              <option value="cash">Cash</option>
              <option value="upi">UPI</option>
              <option value="card">Card</option>
              <option value="due">Due</option>
            </select>
          </div>

          {candidates.length > 0 ? (
            <div className="rounded-md border border-amber-500/30 bg-amber-500/5 p-3">
              <label className="flex items-center gap-2 text-xs font-medium text-amber-200">
                <input
                  type="checkbox"
                  checked={group}
                  onChange={(e) => {
                    setGroup(e.target.checked);
                    if (!e.target.checked) setSelected([]);
                    else setSelected(candidates.map((c) => c.id));
                  }}
                />
                Combine payment with sessions started within 3 minutes
              </label>
              {group ? (
                <div className="mt-2 space-y-1">
                  {candidates.map((c) => {
                    const st = stations.find((s) => s.id === c.station_id);
                    return (
                      <label key={c.id} className="flex items-center gap-2 text-xs">
                        <input
                          type="checkbox"
                          name="group_with"
                          value={c.id}
                          checked={selected.includes(c.id)}
                          onChange={(e) => {
                            setSelected((prev) =>
                              e.target.checked ? [...prev, c.id] : prev.filter((x) => x !== c.id),
                            );
                          }}
                        />
                        {st?.name ?? "Station"} — {c.customer_name || c.customer_phone}
                      </label>
                    );
                  })}
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onCancel} className="rounded-md border border-border px-3 py-1.5 text-xs">
              Cancel
            </button>
            <button type="submit" disabled={pending} className="rounded-md bg-rose-500/20 px-3 py-1.5 text-xs text-rose-300 hover:bg-rose-500/30 disabled:opacity-50">
              {pending ? "Closing…" : "Close & pay"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
