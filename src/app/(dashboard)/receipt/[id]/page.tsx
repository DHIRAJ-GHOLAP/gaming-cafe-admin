import { notFound } from "next/navigation";
import {
  getSettings,
  getSessionById,
  listFoodOrders,
  listGames,
  listStations,
  requireProfile,
} from "@/lib/data";
import { Receipt } from "@/components/receipt/receipt";

export const dynamic = "force-dynamic";

export default async function ReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  await requireProfile();
  const { id } = await params;
  const session = await getSessionById(id);
  if (!session) notFound();
  const [settings, stations, games, foodOrders] = await Promise.all([
    getSettings(),
    listStations(true),
    listGames(true),
    listFoodOrders(session.id),
  ]);
  const station = stations.find((s) => s.id === session.station_id) ?? null;
  const gameTitles = games.filter((g) => session.game_ids.includes(g.id)).map((g) => g.title);
  return (
    <Receipt
      session={session}
      station={station}
      gameTitles={gameTitles}
      foodOrders={foodOrders}
      settings={settings}
    />
  );
}
