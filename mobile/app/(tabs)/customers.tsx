import { useEffect, useState } from "react";
import { ScrollView, Text, View, Pressable } from "react-native";
import { useRouter } from "expo-router";
import { listCustomers, listSessionsByPhone } from "../../src/lib/data";
import type { Customer } from "../../src/types/database";

export default function CustomersScreen() {
  const router = useRouter();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [sessionsByCustomer, setSessionsByCustomer] = useState<Record<string, any[]>>({});

  useEffect(() => {
    (async () => {
      const cs = await listCustomers();
      setCustomers(cs);
      const map: Record<string, any[]> = {};
      for (const c of cs) map[c.phone] = await listSessionsByPhone(c.phone);
      setSessionsByCustomer(map);
    })();
  }, []);

  return (
    <ScrollView style={{ flex: 1, backgroundColor: "#020617" }} contentContainerStyle={{ padding: 12 }}>
      <Text style={{ color: "#f1f5f9", fontSize: 20, fontWeight: "700", marginBottom: 12 }}>Customers</Text>
      {customers.map((c) => {
        const sessions = sessionsByCustomer[c.phone] ?? [];
        return (
          <View key={c.phone} style={{ backgroundColor: "#0f172a", borderRadius: 10, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: "#1e293b" }}>
            <Text style={{ color: "#f1f5f9", fontWeight: "600" }}>{c.name || c.phone}</Text>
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