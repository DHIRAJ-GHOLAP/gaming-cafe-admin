"use client";

import { useEffect, useState, useTransition } from "react";
import { KeyRound, LogOut, Radio } from "lucide-react";
import { Button } from "@/components/ui/button";
import { signOut } from "@/app/(auth)/login/actions";
import { changeOwnPassword } from "@/app/(dashboard)/settings/actions";
import type { Profile } from "@/types/database";

export function TopBar({
  profile,
  cafeName,
  demo,
}: {
  profile: Profile;
  cafeName: string;
  demo: boolean;
}) {
  const [clock, setClock] = useState<string>("");
  const [date, setDate] = useState<string>("");
  const [pwOpen, setPwOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [pwMsg, setPwMsg] = useState<string | null>(null);

  useEffect(() => {
    const render = () => {
      const d = new Date();
      setClock(
        d.toLocaleTimeString("en-IN", {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          hour12: true,
        }),
      );
      setDate(
        d.toLocaleDateString("en-IN", { weekday: "short", day: "2-digit", month: "short" }),
      );
    };
    render();
    const t = setInterval(render, 1000);
    return () => clearInterval(t);
  }, []);

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-border bg-background/85 px-4 backdrop-blur supports-[backdrop-filter]:bg-background/70 sm:px-6">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <h1 className="truncate text-sm font-semibold tracking-tight sm:text-base">
            {cafeName}
          </h1>
          {demo ? (
            <span className="rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-px text-[9px] font-semibold uppercase tracking-wider text-amber-300">
              Demo data
            </span>
          ) : null}
        </div>
        <p className="hidden text-[11px] text-zinc-500 sm:block">
          {date} · Live floor sync
        </p>
      </div>

      <div className="ml-auto flex items-center gap-2">
        <span className="hidden items-center gap-1.5 rounded-md border border-border px-2 py-1 text-[10px] uppercase tracking-[0.14em] text-zinc-400 sm:flex">
          <Radio className="h-3 w-3 text-emerald-400" />
          {demo ? "Local" : "Realtime"}
        </span>
        <span className="num rounded-md border border-border bg-card px-2.5 py-1 text-sm text-zinc-200">
          {clock || "--:--:--"}
        </span>
        <div className="hidden items-center gap-2 border-l border-border pl-2 sm:flex">
          <div className="text-right leading-tight">
            <p className="max-w-[140px] truncate text-xs font-medium">{profile.full_name}</p>
            <p className="text-[10px] uppercase tracking-[0.14em] text-zinc-500">
              {profile.role === "owner" ? "Owner" : "Sub-Admin"}
            </p>
          </div>
        </div>
        <Button variant="ghost" size="icon" aria-label="Change password" title="Change password" onClick={() => { setPwMsg(null); setPwOpen(true); }}>
          <KeyRound />
        </Button>
        <form action={signOut}>
          <Button type="submit" variant="ghost" size="icon" aria-label="Sign out" title="Sign out">
            <LogOut />
          </Button>
        </form>

        {pwOpen ? (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <div className="w-full max-w-sm rounded-lg border border-border bg-card p-5">
              <h3 className="mb-3 text-sm font-semibold">Change password</h3>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const fd = new FormData(e.currentTarget);
                  startTransition(async () => {
                    const res = await changeOwnPassword({} as never, fd);
                    if (res?.error) setPwMsg(res.error);
                    else {
                      setPwMsg(res?.ok ?? "Updated");
                      setTimeout(() => setPwOpen(false), 800);
                    }
                  });
                }}
                className="space-y-3"
              >
                <div>
                  <label className="text-xs text-zinc-400">Current password</label>
                  <input name="current_password" type="password" required className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm" />
                </div>
                <div>
                  <label className="text-xs text-zinc-400">New password</label>
                  <input name="new_password" type="password" minLength={8} required className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm" />
                </div>
                <div>
                  <label className="text-xs text-zinc-400">Confirm new password</label>
                  <input name="confirm_password" type="password" minLength={8} required className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm" />
                </div>
                {pwMsg ? <p className="text-xs text-zinc-400">{pwMsg}</p> : null}
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setPwOpen(false)} className="rounded-md border border-border px-3 py-1.5 text-xs">
                    Cancel
                  </button>
                  <button type="submit" disabled={pending} className="rounded-md bg-emerald-500/20 px-3 py-1.5 text-xs text-emerald-300 hover:bg-emerald-500/30 disabled:opacity-50">
                    {pending ? "Updating…" : "Update"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        ) : null}
      </div>
    </header>
  );
}
