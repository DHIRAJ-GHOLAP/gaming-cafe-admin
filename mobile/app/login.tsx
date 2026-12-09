import { useState } from "react";
import { ScrollView, Text, View, TextInput, Pressable, Alert, ActivityIndicator } from "react-native";
import { useRouter } from "expo-router";
import { signIn } from "../src/lib/auth";

export default function LoginScreen() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSignIn = async () => {
    setLoading(true);
    const res = await signIn(email.trim(), password);
    setLoading(false);
    if (res.error) {
      Alert.alert("Sign in failed", res.error);
      return;
    }
    router.replace("/(tabs)");
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: "#020617" }}
      contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: 24 }}
    >
      <Text style={{ color: "#f1f5f9", fontSize: 24, fontWeight: "700", marginBottom: 8 }}>Cafe Command</Text>
      <Text style={{ color: "#94a3b8", marginBottom: 24 }}>Sign in to continue</Text>

      <TextInput
        placeholder="Email"
        placeholderTextColor="#64748b"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        keyboardType="email-address"
        style={{ backgroundColor: "#0f172a", color: "#f1f5f9", padding: 12, borderRadius: 8, marginBottom: 12 }}
      />
      <TextInput
        placeholder="Password"
        placeholderTextColor="#64748b"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        style={{ backgroundColor: "#0f172a", color: "#f1f5f9", padding: 12, borderRadius: 8, marginBottom: 16 }}
      />
      <Pressable
        onPress={handleSignIn}
        disabled={loading}
        style={{ backgroundColor: "#10b981", padding: 12, borderRadius: 8, alignItems: "center" }}
      >
        {loading ? <ActivityIndicator color="#020617" /> : <Text style={{ color: "#020617", fontWeight: "700" }}>Sign in</Text>}
      </Pressable>
    </ScrollView>
  );
}