import { useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { getSessionById, listFoodOrders, getCustomer } from "../../src/lib/data";
import { computeSessionBill, formatMoney, formatDuration } from "../../src/lib/billing";
import type { Session, Customer } from "../../src/types/database";

export default function ReceiptScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [session, setSession] = useState<Session | null>(null);
  const [orders, setOrders] = useState<any[]>([]);
  const [customer, setCustomer] = useState<Customer | null>(null);

  useEffect(() => {
    if (!id) return;
    (async () => {
      const s = await getSessionById(String(id));
      setSession(s);
      setOrders(await listFoodOrders(String(id)));
      if (s) setCustomer(await getCustomer(s.customer_phone));
    })();
  }, [id]);

  if (!session) {
    return (
      <View style={{ flex: 1, backgroundColor: "#020617", justifyContent: "center", alignItems: "center" }}>
        <Text style={{ color: "#f1f5f9" }}>Receipt not found.</Text>
      </View>
    );
  }

  const now = session.actual_end_at ? Date.parse(session.actual_end_at) : Date.now();
  const started = Date.parse(session.started_at);
  const elapsed = Math.max(0, Math.floor((now - started) / 1000) - (session.total_paused_seconds ?? 0));
  const charges = computeSessionBill({
    elapsedSeconds: elapsed,
    hourlyRate: Number(session.hourly_rate_snapshot ?? 0),
    extraControllers: Number(session.extra_controllers ?? 0),
    extraControllerRate: Number(session.extra_controller_rate_snapshot ?? 0),
    foodSubtotal: Number(session.food_subtotal ?? 0),
    discountType: session.discount_type,
    discountValue: Number(session.discount_value ?? 0),
  });

  return (
    <ScrollView style={{ flex: 1, backgroundColor: "#020617" }} contentContainerStyle={{ padding: 16 }}>
      <Text style={{ color: "#f1f5f9", fontSize: 20, fontWeight: "700", marginBottom: 4 }}>Receipt</Text>
      <Text style={{ color: "#94a3b8", marginBottom: 12 }}>{session.id}</Text>

      <View style={{ backgroundColor: "#0f172a", borderRadius: 10, padding: 12, marginBottom: 12 }}>
        <Text style={{ color: "#f1f5f9" }}>Customer: {customer?.name || session.customer_phone}</Text>
        <Text style={{ color: "#94a3b8", fontSize: 12, marginTop: 4 }}>Phone: {session.customer_phone}</Text>
        <Text style={{ color: "#94a3b8", fontSize: 12 }}>Status: {session.status}</Text>
        <Text style={{ color: "#94a3b8", fontSize: 12 }}>Started: {session.started_at}</Text>
      </View>

      <View style={{ backgroundColor: "#0f172a", borderRadius: 10, padding: 12, marginBottom: 12 }}>
        <Text style={{ color: "#f1f5f9", fontWeight: "600", marginBottom: 6 }}>Charges</Text>
        <Text style={{ color: "#94a3b8" }}>Gaming: {formatMoney(charges.gamingCharge)}</Text>
        <Text style={{ color: "#94a3b8" }}>Controllers: {formatMoney(charges.controllerCharge)}</Text>
        <Text style={{ color: "#94a3b8" }}>Food: {formatMoney(charges.foodSubtotal)}</Text>
        <Text style={{ color: "#94a3b8" }}>Discount: -{formatMoney(charges.discountAmount)}</Text>
        <Text style={{ color: "#f1f5f9", fontWeight: "700", marginTop: 6 }}>Total: {formatMoney(charges.netPayable)}</Text>
        <Text style={{ color: "#94a3b8", fontSize: 12, marginTop: 4 }}>Duration: {formatDuration(elapsed)}</Text>
      </View>

      {orders.length ? (
        <View style={{ backgroundColor: "#0f172a", borderRadius: 10, padding: 12 }}>
          <Text style={{ color: "#f1f5f9", fontWeight: "600", marginBottom: 6 }}>Food items</Text>
          {orders.map((o) => (
            <View key={o.id} style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 4 }}>
              <Text style={{ color: "#94a3b8" }}>{o.item_name_snapshot} x{o.qty}</Text>
              <Text style={{ color: "#f1f5f9" }}>{formatMoney(o.line_total)}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </ScrollView>
  );
}