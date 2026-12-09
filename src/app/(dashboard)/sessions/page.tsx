import { getSettings, isDemoMode, listGames, listMenuItems, listSessions, listStations, requireProfile } from "@/lib/data";
import { SessionsBoard } from "@/components/sessions/sessions-board";

export const dynamic = "force-dynamic";

export default async function SessionsPage() {
  const { profile } = await requireProfile();
  const [settings, stations, sessions, games, menu] = await Promise.all([
    getSettings(),
    listStations(),
    listSessions(),
    listGames(),
    listMenuItems(),
  ]);
  return (
    <SessionsBoard
      settings={settings}
      stations={stations}
      sessions={sessions}
      games={games}
      menu={menu}
      demo={isDemoMode()}
      profile={profile}
    />
  );
}
