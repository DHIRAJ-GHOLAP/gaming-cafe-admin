"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { DEMO_ROLE_COOKIE } from "@/lib/constants";
import { currentMode } from "@/lib/data";
import { supabaseServer } from "@/lib/supabase/server";

export interface AuthState {
  error?: string;
}

function safeNext(value: FormDataEntryValue | null): string {
  const next = typeof value === "string" ? value : "";
  return next.startsWith("/") && !next.startsWith("//") ? next : "/";
}

export async function signIn(_prev: AuthState, formData: FormData): Promise<AuthState> {
  if (currentMode() === "demo") {
    const role = formData.get("demo_role") === "sub_admin" ? "sub_admin" : "owner";
    (await cookies()).set(DEMO_ROLE_COOKIE, role, {
      path: "/",
      sameSite: "lax",
      maxAge: 60 * 60 * 12,
    });
    redirect(safeNext(formData.get("next")));
  }

  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  if (!email || !password) return { error: "Email and password are required." };

  const supabase = await supabaseServer();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { error: error.message };

  redirect(safeNext(formData.get("next")));
}

export async function signOut() {
  if (currentMode() === "demo") {
    (await cookies()).delete(DEMO_ROLE_COOKIE);
    redirect("/login");
  }
  const supabase = await supabaseServer();
  await supabase.auth.signOut();
  redirect("/login");
}
