"use client";

import { useEffect, useState } from "react";
import { LogOut, Radio } from "lucide-react";
import { Button } from "@/components/ui/button";
import { signOut } from "@/app/(auth)/login/actions";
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
        <form action={signOut}>
          <Button type="submit" variant="ghost" size="icon" aria-label="Sign out" title="Sign out">
            <LogOut />
          </Button>
        </form>
      </div>
    </header>
  );
}
