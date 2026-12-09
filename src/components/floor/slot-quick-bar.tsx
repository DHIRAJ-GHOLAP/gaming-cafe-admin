"use client";

import { Keyboard } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatDuration, type StationLiveState } from "@/lib/billing";
import type { Station } from "@/types/database";

const DOT: Record<StationLiveState["view"], string> = {
  empty: "bg-emerald-400",
  occupied: "bg-rose-400",
  ending_soon: "bg-amber-400 animate-pulse",
  pre_booked: "bg-sky-400",
};

export function SlotQuickBar({
  stations,
  states,
  activeStationId,
  onJump,
}: {
  stations: Station[];
  states: Map<string, StationLiveState>;
  activeStationId: string | null;
  onJump: (station: Station) => void;
}) {
  return (
    <div className="panel flex items-stretch gap-1 overflow-x-auto p-1.5">
      <div className="hidden shrink-0 flex-col justify-center border-r border-border px-3 text-[10px] uppercase tracking-[0.16em] text-zinc-500 sm:flex">
        <span className="flex items-center gap-1">
          <Keyboard className="h-3 w-3" /> Jump
        </span>
      </div>
      {stations.map((station) => {
        const state = states.get(station.id);
        const view = state?.view ?? "empty";
        const paused = state?.session?.status === "paused";
        return (
          <button
            key={station.id}
            onClick={() => onJump(station)}
            className={cn(
              "flex min-w-[72px] flex-1 items-center justify-center gap-2 rounded-md px-2.5 py-1.5 transition-colors",
              activeStationId === station.id
                ? "bg-accent text-foreground"
                : "text-zinc-400 hover:bg-accent/60 hover:text-foreground",
            )}
            title={`${station.name} — press ${station.slot_number}`}
          >
            <span className="num text-sm font-semibold">#{station.slot_number}</span>
            <span
              className={cn(
                "h-1.5 w-1.5 rounded-full",
                paused ? "bg-zinc-500" : DOT[view],
              )}
            />
            <span className="num hidden text-[10px] text-zinc-500 sm:inline">
              {state?.remainingSeconds !== null && state?.remainingSeconds !== undefined
                ? formatDuration(state.remainingSeconds, { compact: true })
                : view === "empty"
                  ? "free"
                  : "open"}
            </span>
          </button>
        );
      })}
    </div>
  );
}
