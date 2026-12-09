import { useEffect, useState } from "react";
import {
  ScrollView,
  Text,
  View,
  Pressable,
  Modal,
  TextInput,
  Alert,
} from "react-native";
import { useRouter } from "expo-router";
import {
  listSessions,
  listStations,
  listGames,
  startSession,
  closeSession,
} from "../src/lib/data";
import { formatMoney, formatDuration } from "../src/lib/billing";
import type { Session } from "../src/types/database";

export default function SessionsScreen() {
  const router = useRouter();
  const [filter, setFilter] = useState<"active" | "completed" | "all">("active");
  const [sessions, setSessions] = useState<Session[]>(listSessions());
  const [showStart, setShowStart] = useState(false);

  // start form state
  const [stationId, setStationId] = useState("");
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [expected, setExpected] = useState("");

  const refresh = () => {
    const status = filter === "all" ? undefined : filter === "active" ? ["active", "paused"] : "completed";
    setSessions(listSessions(status as any));
  };

  useEffect(() => {
    refresh();
  }, [filter]);

  const handleStart = () => {
    const res = startSession({
      stationId,
      phone: phone.trim(),
      name: name.trim(),
      expectedMinutes: expected ? Number(expected) : null,
    });
    if (res.error) Alert.alert("Error", res.error);
    else {
      setShowStart(false);
      setPhone("");
      setName("");
      setExpected("");
      refresh();
    }
  };

  const handleClose = (id: string) => {
    const res = closeSession({ sessionId: id, paymentMode: "cash" });
    if (res.error) Alert.alert("Error", res.error);
    else refresh();
  };

  return (
    <View style={{ flex: 1, backgroundColor: "#020617" }}>
      <ScrollView contentContainerStyle={{ padding: 12 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <Text style={{ color: "#f1f5f9", fontSize: 20, fontWeight: "700" }}>Sessions</Text>
          <Pressable
            onPress={() => setShowStart(true)}
            style={{ backgroundColor: "#10b981", paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 }}
          >
            <Text style={{ color: "#020617", fontWeight: "700" }}>Start</Text>
          </Pressable>
        </View>

        <View style={{ flexDirection: "row", gap: 8, marginBottom: 12 }}>
          {(["active", "completed", "all"] as const).map((f) => (
            <Pressable
              key={f}
              onPress={() => setFilter(f)}
              style={{
                paddingHorizontal: 10,
                paddingVertical: 6,
                borderRadius: 6,
                backgroundColor: filter === f ? "#334155" : "#0f172a",
              }}
            >
              <Text style={{ color: "#f1f5f9", fontSize: 12 }}>{f}</Text>
            </Pressable>
          ))}
        </View>

        {sessions.map((s) => (
          <View
            key={s.id}
            style={{
              backgroundColor: "#0f172a",
              borderRadius: 10,
              padding: 12,
              marginBottom: 8,
              borderWidth: 1,
              borderColor: "#1e293b",
            }}
          >
            <Pressable onPress={() => router.push(`/receipt/${s.id}`)}>
              <Text style={{ color: "#f1f5f9", fontWeight: "600" }}>
                {s.id} · {s.customer_name || s.customer_phone}
              </Text>
              <Text style={{ color: "#94a3b8", fontSize: 12, marginTop: 2 }}>
                {s.status} · {formatMoney(s.final_total || 0)}
              </Text>
            </Pressable>
            {s.status !== "completed" && s.status !== "cancelled" ? (
              <Pressable
                onPress={() => handleClose(s.id)}
                style={{ marginTop: 8, alignSelf: "flex-start", backgroundColor: "#f43f5e", paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6 }}
              >
                <Text style={{ color: "#fff", fontSize: 12, fontWeight: "600" }}>Close</Text>
              </Pressable>
            ) : null}
          </View>
        ))}
      </ScrollView>

      <Modal visible={showStart} animationType="slide" transparent>
        <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "flex-end" }}>
          <View style={{ backgroundColor: "#0f172a", padding: 16, borderTopLeftRadius: 16, borderTopRightRadius: 16 }}>
            <Text style={{ color: "#f1f5f9", fontSize: 18, fontWeight: "700", marginBottom: 12 }}>Start session</Text>
            <Text style={{ color: "#94a3b8", marginBottom: 4 }}>Station</Text>
            <ScrollView horizontal style={{ marginBottom: 8 }}>
              {listStations().map((st) => (
                <Pressable
                  key={st.id}
                  onPress={() => setStationId(st.id)}
                  style={{
                    paddingHorizontal: 10,
                    paddingVertical: 6,
                    marginRight: 6,
                    borderRadius: 6,
                    backgroundColor: stationId === st.id ? "#10b981" : "#1e293b",
                  }}
                >
                  <Text style={{ color: stationId === st.id ? "#020617" : "#f1f5f9", fontSize: 12 }}>
                    #{st.slot_number}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
            <TextInput
              placeholder="Phone"
              placeholderTextColor="#64748b"
              value={phone}
              onChangeText={setPhone}
              style={{ backgroundColor: "#1e293b", color: "#f1f5f9", padding: 10, borderRadius: 8, marginBottom: 8 }}
              keyboardType="phone-pad"
            />
            <TextInput
              placeholder="Name (optional)"
              placeholderTextColor="#64748b"
              value={name}
              onChangeText={setName}
              style={{ backgroundColor: "#1e293b", color: "#f1f5f9", padding: 10, borderRadius: 8, marginBottom: 8 }}
            />
            <TextInput
              placeholder="Expected minutes (optional)"
              placeholderTextColor="#64748b"
              value={expected}
              onChangeText={setExpected}
              style={{ backgroundColor: "#1e293b", color: "#f1f5f9", padding: 10, borderRadius: 8, marginBottom: 12 }}
              keyboardType="numeric"
            />
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Pressable
                onPress={() => setShowStart(false)}
                style={{ flex: 1, backgroundColor: "#334155", padding: 12, borderRadius: 8, alignItems: "center" }}
              >
                <Text style={{ color: "#f1f5f9" }}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={handleStart}
                style={{ flex: 1, backgroundColor: "#10b981", padding: 12, borderRadius: 8, alignItems: "center" }}
              >
                <Text style={{ color: "#020617", fontWeight: "700" }}>Start</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}