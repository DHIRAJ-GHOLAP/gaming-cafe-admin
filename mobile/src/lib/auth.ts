import { supabase, hasSupabaseEnv } from "./supabase/client";
import { demoDb } from "./demo/store";
import type { Profile } from "../types/database";

let demoRole: "owner" | "sub_admin" = "owner";

export function getDemoRole() {
  return demoRole;
}
export function setDemoRole(role: "owner" | "sub_admin") {
  demoRole = role;
}

export function currentMode(): "supabase" | "demo" {
  return hasSupabaseEnv() ? "supabase" : "demo";
}

export async function getSessionContext(): Promise<{ mode: "supabase" | "demo"; profile: Profile } | null> {
  if (currentMode() === "demo") {
    const db = demoDb();
    const profile = db.profiles.find((p) => p.role === demoRole) ?? db.profiles[0];
    return { mode: "demo", profile };
  }
  if (!supabase) return null;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle<Profile>();
  if (!profile) {
    return {
      mode: "supabase",
      profile: {
        id: user.id,
        full_name: user.email ?? "Staff",
        role: "sub_admin",
        max_discount_percent: 0,
        can_apply_discount: false,
        is_active: false,
        email: user.email,
        created_at: new Date().toISOString(),
      },
    };
  }
  return { mode: "supabase", profile: { ...profile, email: user.email } };
}

export async function signIn(email: string, password: string) {
  if (!supabase) return { error: "Supabase not configured." };
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { error: error.message };
  return { ok: true };
}

export async function signOut() {
  if (supabase) await supabase.auth.signOut();
}