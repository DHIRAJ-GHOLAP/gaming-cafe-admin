import { Stack, useRouter, useSegments } from "expo-router";
import { useEffect, useState } from "react";
import { getSessionContext } from "../src/lib/auth";

export default function RootLayout() {
  const segments = useSegments();
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [authed, setAuthed] = useState(true);

  useEffect(() => {
    (async () => {
      const ctx = await getSessionContext();
      setAuthed(!!ctx);
      setReady(true);
    })();
  }, [segments]);

  useEffect(() => {
    if (!ready) return;
    const inLogin = segments[0] === "login";
    if (!authed && !inLogin) router.replace("/login");
    if (authed && inLogin) router.replace("/(tabs)");
  }, [ready, authed, segments]);

  if (!ready) return null;

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="login" />
      <Stack.Screen name="receipt/[id]" />
    </Stack>
  );
}