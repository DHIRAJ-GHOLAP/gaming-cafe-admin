/**
 * Role-based access control.
 *
 * These helpers gate the UI. They are *not* the security boundary — the
 * database enforces the same matrix through RLS (`is_owner()` + per-table
 * policies in 001_initial_schema.sql). Server actions re-check here as well
 * so a hand-crafted POST cannot bypass a hidden button.
 */

import type { Profile, Role } from "@/types/database";

export const CAPABILITIES = [
  "floor.view",
  "session.manage",
  "session.discount",
  "session.override_price",
  "session.close",
  "session.void",
  "games.tag",
  "food.order",
  "bookings.manage",
  "bookings.whatsapp",
  "customers.view",
  "settings.view",
  "settings.edit",
  "staff.manage",
  "announcements.manage",
  "finance.view",
  "audit.view",
] as const;

export type Capability = (typeof CAPABILITIES)[number];

const OWNER_ONLY: Capability[] = [
  "settings.view",
  "settings.edit",
  "staff.manage",
  "announcements.manage",
  "finance.view",
  "audit.view",
  "session.void",
  "session.override_price",
];

const SUB_ADMIN_ALLOWED: Capability[] = [
  "floor.view",
  "session.manage",
  "session.discount",
  "session.close",
  "games.tag",
  "food.order",
  "bookings.manage",
  "bookings.whatsapp",
  "customers.view",
];

export function can(role: Role | undefined | null, capability: Capability): boolean {
  if (!role) return false;
  if (role === "owner") return true;
  if (OWNER_ONLY.includes(capability)) return false;
  return SUB_ADMIN_ALLOWED.includes(capability);
}

export function canForProfile(
  profile: Pick<Profile, "role" | "can_apply_discount" | "is_active"> | null | undefined,
  capability: Capability,
): boolean {
  if (!profile || !profile.is_active) return false;
  if (capability === "session.discount" && profile.role === "sub_admin" && !profile.can_apply_discount) {
    return false;
  }
  return can(profile.role, capability);
}

export class PermissionError extends Error {
  constructor(message = "You do not have permission to perform this action.") {
    super(message);
    this.name = "PermissionError";
  }
}

export function assertCapability(
  profile: Pick<Profile, "role" | "can_apply_discount" | "is_active"> | null | undefined,
  capability: Capability,
): asserts profile is Profile {
  if (!canForProfile(profile, capability)) throw new PermissionError();
}

export function isOwner(profile: { role: Role } | null | undefined): boolean {
  return profile?.role === "owner";
}
