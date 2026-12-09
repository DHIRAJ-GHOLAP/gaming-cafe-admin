import { Settings2 } from "lucide-react";
import {
  getSettings,
  isDemoMode,
  listGames,
  listMenuItems,
  listStaff,
  listStations,
  requireOwner,
} from "@/lib/data";
import { CafeSettingsForm } from "@/components/settings/cafe-settings-form";
import { StationManager } from "@/components/settings/station-manager";
import { GameManager } from "@/components/settings/game-manager";
import { MenuManager } from "@/components/settings/menu-manager";
import { StaffManager } from "@/components/settings/staff-manager";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  await requireOwner();

  const [settings, stations, games, menu, staff] = await Promise.all([
    getSettings(),
    listStations(true),
    listGames(true),
    listMenuItems(true),
    listStaff(),
  ]);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight">
          <Settings2 className="h-4 w-4 text-emerald-400" />
          Settings
        </h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Everything the floor runs on is configured here — no slot counts, rates, games or
          menu items are hardcoded.
          {isDemoMode()
            ? " Changes live in memory until Supabase is connected."
            : " Owner-only; Sub-Admins cannot read or write these screens."}
        </p>
      </div>

      <CafeSettingsForm settings={settings} />
      <StationManager stations={stations} />
      <GameManager games={games} />
      <MenuManager menu={menu} />
      <StaffManager staff={staff} mode={isDemoMode() ? "demo" : "supabase"} />
    </div>
  );
}
