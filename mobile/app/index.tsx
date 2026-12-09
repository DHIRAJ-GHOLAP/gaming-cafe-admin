import { useEffect, useState } from "react";
import { ScrollView, Text, View, Pressable } from "react-native";
import { useRouter } from "expo-router";
import { listStations, listSessions, listSessions as ls } from "../src/lib/data";
import { stationLiveState } from "../src/lib/billing";
import type { Station, Session } from "../src/types/database";

const STATUS_COLOR: Record<string, string> = {
  empty: "#10b981",
  occupied: "#f43f5e",
  ending_soon: "#f59e0b",
  pre_booked: "#0ea5e9",
};

export default function FloorScreen() {
  const router = useRouter();
  const [now, setNow] = useState(Date.now());
  const [stations, setStations] = useState(listStations());
  const [sessions, setSessions] = useState<Session[]>(listSessions(["active", "paused"]));

  useEffect(() => {
    const t = setInterval(() => {
      setNow(Date.now());
      setSessions(listSessions(["active", "paused"]));
    }, 1000);
    return () => clearInterval(t);
  }, []);

  const bookings: any[] = [];

  return (
    <ScrollView style={{ flex: 1, backgroundColor: "#020617" }} contentContainerStyle={{ padding: 12 }}>
      <Text style={{ color: "#f1f5f9", fontSize: 20, fontWeight: "700", marginBottom: 12 }}>
        Floor
      </Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        {stations.map((st) => {
          const live = stationLiveState(st, sessions, bookings, now);
          const color = STATUS_COLOR[live.view];
          return (
            <Pressable
              key={st.id}
              onPress={() => {
                if (live.session) router.push(`/receipt/${live.session.id}`);
              }}
              style={{
                width: "47%",
                backgroundColor: "#0f172a",
                borderRadius: 12,
                padding: 12,
                borderWidth: 1,
                borderColor: color,
              }}
            >
              <Text style={{ color: "#f1f5f9", fontWeight: "600" }}>
                #{st.slot_number} {st.name}
              </Text>
              <Text style={{ color, marginTop: 4, textTransform: "uppercase", fontSize: 12 }}>
                {live.view.replace("_", " ")}
              </Text>
              {live.session ? (
                <Text style={{ color: "#94a3b8", marginTop: 6, fontSize: 12 }}>
                  {live.charges ? `₹${live.charges.net.toFixed(0)}` : ""} ·{" "}
                  {Math.floor(live.billableSeconds / 60)}m
                </Text>
              ) : null}
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}