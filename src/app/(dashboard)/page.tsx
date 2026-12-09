import { CalendarClock } from "lucide-react";
import { getFloorSnapshot, isDemoMode, requireProfile } from "@/lib/data";
import { canForProfile } from "@/lib/permissions";
import { formatClock } from "@/lib/billing";
import { FloorBoard } from "@/components/floor/floor-board";

export const dynamic = "force-dynamic";

export default async function FloorPage() {
  const { profile } = await requireProfile();
  const snapshot = await getFloorSnapshot();
  const demo = isDemoMode();
  const canBook = canForProfile(profile, "bookings.manage");

  return (
    <div className="space-y-4">
      {!canBook ? null : snapshot.bookings.length ? (
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-2 rounded-md border border-sky-500/25 bg-sky-500/10 px-3 py-2 text-xs text-sky-200">
          <CalendarClock className="h-3.5 w-3.5 shrink-0" />
          <span>
            {snapshot.bookings.length} booking
            {snapshot.bookings.length > 1 ? "s" : ""} arriving within 30 minutes:{" "}
            {snapshot.bookings
              .map(
                (b) =>
                  `#${snapshot.stations.find((s) => s.id === b.station_id)?.slot_number ?? "?"} at ${formatClock(
                    b.start_time,
                  )}`,
              )
              .join(" · ")}
          </span>
        </div>
      ) : null}

      <FloorBoard snapshot={snapshot} demo={demo} />
    </div>
  );
}
