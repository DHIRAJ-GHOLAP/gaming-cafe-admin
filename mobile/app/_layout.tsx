import { Tabs } from "expo-router";
import { StatusBar } from "expo-status-bar";

export default function Layout() {
  return (
    <>
      <StatusBar style="light" />
      <Tabs
        screenOptions={{
          tabBarActiveTintColor: "#34d399",
          tabBarInactiveTintColor: "#94a3b8",
          tabBarStyle: { backgroundColor: "#0f172a", borderTopColor: "#1e293b" },
          headerStyle: { backgroundColor: "#0f172a" },
          headerTintColor: "#f1f5f9",
        }}
      >
        <Tabs.Screen
          name="index"
          options={{
            title: "Floor",

          }}
        />
        <Tabs.Screen
          name="sessions"
          options={{
            title: "Sessions",

          }}
        />
        <Tabs.Screen
          name="customers"
          options={{
            title: "Customers",

          }}
        />
        <Tabs.Screen
          name="settings"
          options={{
            title: "Settings",

          }}
        />
      </Tabs>
    </>
  );
}