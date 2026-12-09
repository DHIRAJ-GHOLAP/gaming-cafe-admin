import { useState } from "react";
import { ScrollView, Text, View, Pressable } from "react-native";
import { getRole, setRole } from "../src/lib/auth";
import { getSettings } from "../src/lib/data";

export default function SettingsScreen() {
  const [role, setR] = useState(getRole());
  const settings = getSettings();

  const toggle = () => {
    const next = role === "owner" ? "sub_admin" : "owner";
    setRole(next);
    setR(next);
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: "#020617" }} contentContainerStyle={{ padding: 16 }}>
      <Text style={{ color: "#f1f5f9", fontSize: 20, fontWeight: "700", marginBottom: 12 }}>Settings</Text>
      <View style={{ backgroundColor: "#0f172a", borderRadius: 10, padding: 12, marginBottom: 12 }}>
        <Text style={{ color: "#f1f5f9", fontWeight: "600" }}>{settings.cafe_name}</Text>
        <Text style={{ color: "#94a3b8", fontSize: 12, marginTop: 4 }}>Demo mode (no Supabase)</Text>
      </View>
      <View style={{ backgroundColor: "#0f172a", borderRadius: 10, padding: 12 }}>
        <Text style={{ color: "#f1f5f9", marginBottom: 8 }}>Current role: {role}</Text>
        <Pressable
          onPress={toggle}
          style={{ backgroundColor: "#334155", padding: 10, borderRadius: 8, alignItems: "center" }}
        >
          <Text style={{ color: "#f1f5f9" }}>Switch role</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}