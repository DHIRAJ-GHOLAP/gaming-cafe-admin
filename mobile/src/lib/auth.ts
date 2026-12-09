import type { Profile } from "../types/database";
import { demoDb } from "./demo/store";

let currentRole: "owner" | "sub_admin" = "owner";

export function getRole() {
  return currentRole;
}

export function setRole(role: "owner" | "sub_admin") {
  currentRole = role;
}

export function currentProfile(): Profile {
  const db = demoDb();
  return db.profiles.find((p) => p.role === currentRole) ?? db.profiles[0];
}