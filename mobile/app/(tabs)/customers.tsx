import { useEffect, useState } from "react";
import { ScrollView, Text, View, Pressable, TextInput } from "react-native";
import { useRouter } from "expo-router";
import { listCustomers, listSessionsByPhone } from "../../src/lib/data";
import type { Customer } from "../../src/types/database";

function rankFor(visits: number): { label: string; color: string } | null {
  if (visits >= 50) return { label: "Gold", color: "#fbbf24" };
  if (visits >= 20) return { label: "Silver", color: "#cbd5e1" };
  if (visits >= 7) return { label: "Bronze", color: "#fb923c" };
  return null;
}

export default function CustomersScreen() {
  const router = useRouter();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [sessionsByCustomer, setSessionsByCustomer] = useState<Record<string, any[]>>({});
  const [q, setQ] = useState("");

  useEffect(() => {
    (async () => {
      const cs = await listCustomers();
      setCustomers(cs);
      const map: Record<string, any[]> = {};
      for (const c of cs) map[c.phone] = await listSessionsByPhone(c.phone);
      setSessionsByCustomer(map);
    })();
  }, []);

  const term = q.trim().toLowerCase();
  const filtered = customers.filter((c) => !term || c.phone.includes(term) || (c.name ?? "").toLowerCase().includes(term));

  return (
    <ScrollView style={{ flex: 1, backgroundColor: "#020617" }} contentContainerStyle={{ padding: 12 }}>
      <Text style={{ color: "#f1f5f9", fontSize: 20, fontWeight: "700", marginBottom: 12 }}>Customers</Text>
      <TextInput placeholder="Search phone or name" placeholderTextColor="#64748b" value={q} onChangeText={setQ} style={{ backgroundColor: "#1e293b", color: "#f1f5f9", padding: 10, borderRadius: 8, marginBottom: 12 }} />
      {filtered.map((c) => {
        const sessions = sessionsByCustomer[c.phone] ?? [];
        return (
          <View key={c.phone} style={{ backgroundColor: "#0f172a", borderRadius: 10, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: "#1e293b" }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Text style={{ color: "#f1f5f9", fontWeight: "600" }}>{c.name || c.phone}</Text>
              {(() => {
                const r = rankFor(sessions.length);
                return r ? (
                  <Text style={{ color: r.color, fontSize: 11, fontWeight: "600" }}>{r.label} · {sessions.length}</Text>
                ) : null;
              })()}
            </View>
            <Text style={{ color: "#94a3b8", fontSize: 12 }}>{c.phone}</Text>
            <View style={{ marginTop: 8 }}>
              {sessions.slice(0, 5).map((s) => (
                <Pressable key={s.id} onPress={() => router.push(`/receipt/${s.id}`)} style={{ paddingVertical: 4 }}>
                  <Text style={{ color: "#34d399", fontSize: 12 }}>{s.id} · {s.status} — Print again</Text>
                </Pressable>
              ))}
            </View>
          </View>
        );
      })}
    </ScrollView>
  );
}