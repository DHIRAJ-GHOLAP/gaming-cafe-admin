import { useEffect, useState } from "react";
import { ScrollView, Text, View, Pressable, TextInput, Alert } from "react-native";
import { useRouter } from "expo-router";
import { getDemoRole, setDemoRole, signIn, signOut, currentMode, getSessionContext } from "../../src/lib/auth";
import { getSettings } from "../../src/lib/data";
import type { CafeSettings } from "../../src/types/database";

export default function SettingsScreen() {
  const router = useRouter();
  const [role, setR] = useState(getDemoRole());
  const [settings, setSettings] = useState<CafeSettings | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [profileName, setProfileName] = useState("");

  useEffect(() => {
    (async () => {
      setSettings(await getSettings());
      const ctx = await getSessionContext();
      if (ctx) setProfileName(ctx.profile.full_name);
    })();
  }, []);

  const toggle = () => {
    const next = role === "owner" ? "sub_admin" : "owner";
    setDemoRole(next);
    setR(next);
  };

  const handleSignIn = async () => {
    const res = await signIn(email.trim(), password);
    if (res.error) Alert.alert("Sign in failed", res.error);
    else {
      const ctx = await getSessionContext();
      if (ctx) setProfileName(ctx.profile.full_name);
      setSettings(await getSettings());
    }
  };

  const handleSignOut = async () => {
    await signOut();
    setProfileName("");
    if (currentMode() === "supabase") router.replace("/login");
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: "#020617" }} contentContainerStyle={{ padding: 16 }}>
      <Text style={{ color: "#f1f5f9", fontSize: 20, fontWeight: "700", marginBottom: 12 }}>Settings</Text>
      <View style={{ backgroundColor: "#0f172a", borderRadius: 10, padding: 12, marginBottom: 12 }}>
        <Text style={{ color: "#f1f5f9", fontWeight: "600" }}>{settings?.cafe_name}</Text>
        <Text style={{ color: "#94a3b8", fontSize: 12, marginTop: 4 }}>
          Mode: {currentMode()} {profileName ? `· ${profileName}` : ""}
        </Text>
      </View>

      {currentMode() === "demo" ? (
        <View style={{ backgroundColor: "#0f172a", borderRadius: 10, padding: 12, marginBottom: 12 }}>
          <Text style={{ color: "#f1f5f9", marginBottom: 8 }}>Demo role: {role}</Text>
          <Pressable onPress={toggle} style={{ backgroundColor: "#334155", padding: 10, borderRadius: 8, alignItems: "center" }}>
            <Text style={{ color: "#f1f5f9" }}>Switch role</Text>
          </Pressable>
        </View>
      ) : (
        <View style={{ backgroundColor: "#0f172a", borderRadius: 10, padding: 12, marginBottom: 12 }}>
          <Text style={{ color: "#f1f5f9", marginBottom: 8 }}>Sign in</Text>
          <TextInput placeholder="Email" placeholderTextColor="#64748b" value={email} onChangeText={setEmail} autoCapitalize="none" style={{ backgroundColor: "#1e293b", color: "#f1f5f9", padding: 10, borderRadius: 8, marginBottom: 8 }} />
          <TextInput placeholder="Password" placeholderTextColor="#64748b" value={password} onChangeText={setPassword} secureTextEntry style={{ backgroundColor: "#1e293b", color: "#f1f5f9", padding: 10, borderRadius: 8, marginBottom: 8 }} />
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Pressable onPress={handleSignIn} style={{ flex: 1, backgroundColor: "#10b981", padding: 10, borderRadius: 8, alignItems: "center" }}>
              <Text style={{ color: "#020617", fontWeight: "700" }}>Sign in</Text>
            </Pressable>
            <Pressable onPress={handleSignOut} style={{ flex: 1, backgroundColor: "#334155", padding: 10, borderRadius: 8, alignItems: "center" }}>
              <Text style={{ color: "#f1f5f9" }}>Sign out</Text>
            </Pressable>
          </View>
        </View>
      )}
    </ScrollView>
  );
}