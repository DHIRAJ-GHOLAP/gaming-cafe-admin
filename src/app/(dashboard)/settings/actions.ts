"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { currentMode, getSessionContext } from "@/lib/data";
import { demoDb, demoId } from "@/lib/demo/store";
import { supabaseAdmin, supabaseServer } from "@/lib/supabase/server";

export interface ActionState {
  ok?: string;
  error?: string;
}

const NOW = () => new Date().toISOString();

/* --------------------------------- guards --------------------------------- */

async function guardOwner() {
  const ctx = await getSessionContext();
  if (!ctx) return { ctx: null, error: "Not signed in." as const };
  if (ctx.profile.role !== "owner") return { ctx: null, error: "Owner access required." as const };
  if (!ctx.profile.is_active) return { ctx: null, error: "This account is deactivated." as const };
  return { ctx, error: null };
}

function firstIssue(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Invalid input.";
}

function dbErrorMessage(message: string): string {
  if (message.includes("duplicate key") || message.includes("23505")) {
    return "That value already exists — slot numbers and game titles must be unique.";
  }
  if (message.includes("row-level security") || message.includes("42501")) {
    return "Blocked by database policy (RLS). Sign in as the owner.";
  }
  return message;
}

async function writeAudit(args: {
  actorId: string;
  action: string;
  table: string;
  entityId: string;
  oldValue?: unknown;
  newValue?: unknown;
}) {
  if (currentMode() === "demo") {
    demoDb().auditLogs.push({
      id: demoId("al"),
      actor_id: args.actorId,
      action: args.action,
      entity_table: args.table,
      entity_id: args.entityId,
      old_value: args.oldValue ?? null,
      new_value: args.newValue ?? null,
      created_at: NOW(),
    });
    return;
  }
  const supabase = await supabaseServer();
  await supabase.from("audit_logs").insert({
    actor_id: args.actorId,
    action: args.action,
    entity_table: args.table,
    entity_id: args.entityId,
    old_value: args.oldValue ?? null,
    new_value: args.newValue ?? null,
  });
}

function revalidateAll() {
  revalidatePath("/settings");
  revalidatePath("/");
}

/* ------------------------------ cafe settings ----------------------------- */

const settingsSchema = z.object({
  cafe_name: z.string().trim().min(2, "Cafe name is required.").max(80),
  maps_url: z
    .string()
    .trim()
    .max(500)
    .refine((v) => v === "" || /^https?:\/\//i.test(v), "Maps link must start with http(s)://"),
  default_booking_reminder: z.string().trim().min(5, "Reminder text is required.").max(500),
  currency_symbol: z.string().trim().min(1, "Currency symbol is required.").max(4),
  opening_cash_balance: z.coerce.number().min(0).max(10_000_000),
  opening_bank_balance: z.coerce.number().min(0).max(10_000_000),
  whatsapp_cloud_enabled: z.coerce.boolean().optional(),
});

export async function saveCafeSettings(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { ctx, error } = await guardOwner();
  if (!ctx) return { error };

  const parsed = settingsSchema.safeParse({
    cafe_name: formData.get("cafe_name"),
    maps_url: formData.get("maps_url") ?? "",
    default_booking_reminder: formData.get("default_booking_reminder"),
    currency_symbol: formData.get("currency_symbol"),
    opening_cash_balance: formData.get("opening_cash_balance") ?? 0,
    opening_bank_balance: formData.get("opening_bank_balance") ?? 0,
    whatsapp_cloud_enabled: formData.get("whatsapp_cloud_enabled") === "on",
  });
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const next = parsed.data;

  if (currentMode() === "demo") {
    const db = demoDb();
    const old = { ...db.settings };
    db.settings = { ...db.settings, ...next, updated_at: NOW() };
    await writeAudit({
      actorId: ctx.profile.id,
      action: "settings.update",
      table: "cafe_settings",
      entityId: "1",
      oldValue: old,
      newValue: next,
    });
    revalidateAll();
    return { ok: "Cafe settings saved." };
  }

  const supabase = await supabaseServer();
  const { error: dbError } = await supabase
    .from("cafe_settings")
    .upsert({ id: 1, ...next, updated_at: NOW() }, { onConflict: "id" });
  if (dbError) return { error: dbErrorMessage(dbError.message) };

  await writeAudit({
    actorId: ctx.profile.id,
    action: "settings.update",
    table: "cafe_settings",
    entityId: "1",
    newValue: next,
  });
  revalidateAll();
  return { ok: "Cafe settings saved." };
}

/* --------------------------------- stations -------------------------------- */

const stationSchema = z.object({
  id: z.string().optional(),
  slot_number: z.coerce.number().int().min(1, "Slot must be 1 or higher.").max(99),
  name: z.string().trim().min(2, "Station name is required.").max(60),
  category: z.enum(["driving_sim", "ps5", "rc_zone", "other"]),
  floor_zone: z.enum(["left", "center", "right", "front"]),
  hourly_rate: z.coerce.number().min(0, "Rate cannot be negative.").max(100_000),
  multiplayer_rate: z.coerce.number().min(0, "Rate cannot be negative.").max(100_000),
  extra_controller_rate: z.coerce.number().min(0, "Rate cannot be negative.").max(100_000),
});

export async function saveStation(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { ctx, error } = await guardOwner();
  if (!ctx) return { error };

  const parsed = stationSchema.safeParse({
    id: (formData.get("id") as string) || undefined,
    slot_number: formData.get("slot_number"),
    name: formData.get("name"),
    category: formData.get("category"),
    floor_zone: formData.get("floor_zone"),
    hourly_rate: formData.get("hourly_rate"),
    multiplayer_rate: formData.get("multiplayer_rate"),
    extra_controller_rate: formData.get("extra_controller_rate"),
  });
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const input = parsed.data;

  if (currentMode() === "demo") {
    const db = demoDb();
    const clash = db.stations.find(
      (s) => s.slot_number === input.slot_number && s.id !== input.id,
    );
    if (clash) return { error: `Slot #${input.slot_number} is already used by ${clash.name}.` };

    if (input.id) {
      const station = db.stations.find((s) => s.id === input.id);
      if (!station) return { error: "Station not found." };
      const old = { ...station };
      Object.assign(station, {
        slot_number: input.slot_number,
        name: input.name,
        category: input.category,
        floor_zone: input.floor_zone,
        hourly_rate: input.hourly_rate,
        multiplayer_rate: input.multiplayer_rate,
        extra_controller_rate: input.extra_controller_rate,
      });
      await writeAudit({
        actorId: ctx.profile.id,
        action: "station.update",
        table: "stations",
        entityId: station.id,
        oldValue: old,
        newValue: input,
      });
    } else {
      const order = Math.max(0, ...db.stations.map((s) => s.grid_order)) + 1;
      db.stations.push({
        id: demoId("st"),
        slot_number: input.slot_number,
        name: input.name,
        category: input.category,
        floor_zone: input.floor_zone,
        grid_order: order,
        hourly_rate: input.hourly_rate,
        multiplayer_rate: input.multiplayer_rate,
        extra_controller_rate: input.extra_controller_rate,
        is_active: true,
        created_at: NOW(),
      });
      await writeAudit({
        actorId: ctx.profile.id,
        action: "station.create",
        table: "stations",
        entityId: String(input.slot_number),
        newValue: input,
      });
    }
    revalidateAll();
    return { ok: input.id ? "Station updated." : "Station added." };
  }

  const supabase = await supabaseServer();
  if (input.id) {
    const { error: dbError } = await supabase
      .from("stations")
      .update({
        slot_number: input.slot_number,
        name: input.name,
        category: input.category,
        floor_zone: input.floor_zone,
        hourly_rate: input.hourly_rate,
        multiplayer_rate: input.multiplayer_rate,
        extra_controller_rate: input.extra_controller_rate,
      })
      .eq("id", input.id);
    if (dbError) return { error: dbErrorMessage(dbError.message) };
  } else {
    const { data: maxRow } = await supabase
      .from("stations")
      .select("grid_order")
      .order("grid_order", { ascending: false })
      .limit(1)
      .maybeSingle<{ grid_order: number }>();
    const { error: dbError } = await supabase.from("stations").insert({
      slot_number: input.slot_number,
      name: input.name,
      category: input.category,
      floor_zone: input.floor_zone,
      hourly_rate: input.hourly_rate,
      extra_controller_rate: input.extra_controller_rate,
      grid_order: (maxRow?.grid_order ?? 0) + 1,
      multiplayer_rate: input.multiplayer_rate,
    });
    if (dbError) return { error: dbErrorMessage(dbError.message) };
  }

  await writeAudit({
    actorId: ctx.profile.id,
    action: input.id ? "station.update" : "station.create",
    table: "stations",
    entityId: input.id ?? String(input.slot_number),
    newValue: input,
  });
  revalidateAll();
  return { ok: input.id ? "Station updated." : "Station added." };
}

export async function setStationActive(formData: FormData): Promise<void> {
  const { ctx } = await guardOwner();
  if (!ctx) return;
  const id = String(formData.get("id") ?? "");
  const active = String(formData.get("active") ?? "") === "true";
  if (!id) return;

  if (currentMode() === "demo") {
    const station = demoDb().stations.find((s) => s.id === id);
    if (!station) return;
    station.is_active = active;
  } else {
    const supabase = await supabaseServer();
    const { error } = await supabase.from("stations").update({ is_active: active }).eq("id", id);
    if (error) return;
  }

  await writeAudit({
    actorId: ctx.profile.id,
    action: active ? "station.restore" : "station.archive",
    table: "stations",
    entityId: id,
    newValue: { is_active: active },
  });
  revalidateAll();
}

export async function moveStation(formData: FormData): Promise<void> {
  const { ctx } = await guardOwner();
  if (!ctx) return;
  const id = String(formData.get("id") ?? "");
  const direction = String(formData.get("direction") ?? "up");
  if (!id) return;

  if (currentMode() === "demo") {
    const db = demoDb();
    const ordered = db.stations
      .slice()
      .sort((a, b) => a.grid_order - b.grid_order || a.slot_number - b.slot_number);
    const index = ordered.findIndex((s) => s.id === id);
    const swapWith = direction === "up" ? index - 1 : index + 1;
    if (index < 0 || swapWith < 0 || swapWith >= ordered.length) return;
    const a = ordered[index];
    const b = ordered[swapWith];
    const tmp = a.grid_order;
    a.grid_order = b.grid_order;
    b.grid_order = tmp;
  } else {
    const supabase = await supabaseServer();
    const { data: rows } = await supabase
      .from("stations")
      .select("id, grid_order")
      .order("grid_order", { ascending: true })
      .order("slot_number", { ascending: true })
      .returns<{ id: string; grid_order: number }[]>();
    const ordered = rows ?? [];
    const index = ordered.findIndex((s) => s.id === id);
    const swapWith = direction === "up" ? index - 1 : index + 1;
    if (index < 0 || swapWith < 0 || swapWith >= ordered.length) return;
    const a = ordered[index];
    const b = ordered[swapWith];
    await supabase.from("stations").update({ grid_order: b.grid_order }).eq("id", a.id);
    await supabase.from("stations").update({ grid_order: a.grid_order }).eq("id", b.id);
  }

  await writeAudit({
    actorId: ctx.profile.id,
    action: "station.reorder",
    table: "stations",
    entityId: id,
    newValue: { direction },
  });
  revalidateAll();
}

/* ---------------------------------- games --------------------------------- */

export async function createGame(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ctx, error } = await guardOwner();
  if (!ctx) return { error };

  const rawSpecial = String(formData.get("special_rate") ?? "").trim();
  const specialRate = rawSpecial === "" ? null : Number(rawSpecial);
  if (specialRate !== null && (!Number.isFinite(specialRate) || specialRate < 0)) {
    return { error: "Special rate must be a number of 0 or more (blank = none)." };
  }

  const parsed = z
    .object({
      title: z.string().trim().min(1, "Game title is required.").max(80),
      platform: z.string().trim().min(1).max(30),
    })
    .safeParse({
      title: formData.get("title"),
      platform: formData.get("platform") || "PS5",
    });
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  if (currentMode() === "demo") {
    const db = demoDb();
    if (db.games.some((g) => g.title.toLowerCase() === parsed.data.title.toLowerCase())) {
      return { error: "That game is already in the catalog." };
    }
    db.games.push({
      id: demoId("gm"),
      title: parsed.data.title,
      platform: parsed.data.platform,
      special_rate: specialRate,
      is_active: true,
    });
  } else {
    const supabase = await supabaseServer();
    const { error: dbError } = await supabase
      .from("games_catalog")
      .insert({ ...parsed.data, special_rate: specialRate });
    if (dbError) return { error: dbErrorMessage(dbError.message) };
  }

  await writeAudit({
    actorId: ctx.profile.id,
    action: "game.create",
    table: "games_catalog",
    entityId: parsed.data.title,
    newValue: parsed.data,
  });
  revalidateAll();
  return { ok: "Game added to catalog." };
}

export async function setGameActive(formData: FormData): Promise<void> {
  const { ctx } = await guardOwner();
  if (!ctx) return;
  const id = String(formData.get("id") ?? "");
  const active = String(formData.get("active") ?? "") === "true";
  if (!id) return;

  if (currentMode() === "demo") {
    const game = demoDb().games.find((g) => g.id === id);
    if (!game) return;
    game.is_active = active;
  } else {
    const supabase = await supabaseServer();
    const { error } = await supabase.from("games_catalog").update({ is_active: active }).eq("id", id);
    if (error) return;
  }
  await writeAudit({
    actorId: ctx.profile.id,
    action: active ? "game.restore" : "game.archive",
    table: "games_catalog",
    entityId: id,
    newValue: { is_active: active },
  });
  revalidateAll();
}

export async function setGameSpecialRate(formData: FormData): Promise<void> {
  const { ctx } = await guardOwner();
  if (!ctx) return;
  const id = String(formData.get("id") ?? "");
  const raw = String(formData.get("special_rate") ?? "").trim();
  const rate = raw === "" ? null : Number(raw);
  if (!id) return;
  if (rate !== null && (!Number.isFinite(rate) || rate < 0)) return;

  if (currentMode() === "demo") {
    const game = demoDb().games.find((g) => g.id === id);
    if (!game) return;
    game.special_rate = rate;
  } else {
    const supabase = await supabaseServer();
    const { error } = await supabase.from("games_catalog").update({ special_rate: rate }).eq("id", id);
    if (error) return;
  }
  await writeAudit({
    actorId: ctx.profile.id,
    action: "game.special_rate",
    table: "games_catalog",
    entityId: id,
    newValue: { special_rate: rate },
  });
  revalidateAll();
}

/* -------------------------------- menu items ------------------------------- */

const menuSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(1, "Item name is required.").max(60),
  category: z.string().trim().min(1, "Category is required.").max(30),
  price: z.coerce.number().min(0, "Price cannot be negative.").max(100_000),
});

export async function saveMenuItem(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { ctx, error } = await guardOwner();
  if (!ctx) return { error };

  const parsed = menuSchema.safeParse({
    id: (formData.get("id") as string) || undefined,
    name: formData.get("name"),
    category: formData.get("category"),
    price: formData.get("price"),
  });
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const input = parsed.data;

  const rawStock = String(formData.get("stock_qty") ?? "").trim();
  const stockNumber = Math.trunc(Number(rawStock));
  if (rawStock !== "" && (!Number.isFinite(stockNumber) || stockNumber < 0)) {
    return { error: "Stock must be a whole number of 0 or more (blank = untracked)." };
  }
  const stock = rawStock === "" ? null : stockNumber;

  if (currentMode() === "demo") {
    const db = demoDb();
    if (input.id) {
      const item = db.menu.find((m) => m.id === input.id);
      if (!item) return { error: "Menu item not found." };
      const old = { ...item };
      Object.assign(item, {
        name: input.name,
        category: input.category,
        price: input.price,
        stock_qty: stock,
      });
      await writeAudit({
        actorId: ctx.profile.id,
        action: "menu.update",
        table: "menu_items",
        entityId: item.id,
        oldValue: old,
        newValue: { ...input, stock_qty: stock },
      });
    } else {
      db.menu.push({
        id: demoId("mi"),
        name: input.name,
        category: input.category,
        price: input.price,
        stock_qty: stock,
        is_active: true,
      });
      await writeAudit({
        actorId: ctx.profile.id,
        action: "menu.create",
        table: "menu_items",
        entityId: input.name,
        newValue: { ...input, stock_qty: stock },
      });
    }
    revalidateAll();
    return { ok: input.id ? "Menu item updated." : "Menu item added." };
  }

  const supabase = await supabaseServer();
  if (input.id) {
    const { error: dbError } = await supabase
      .from("menu_items")
      .update({
        name: input.name,
        category: input.category,
        price: input.price,
        stock_qty: stock,
      })
      .eq("id", input.id);
    if (dbError) return { error: dbErrorMessage(dbError.message) };
  } else {
    const { error: dbError } = await supabase.from("menu_items").insert({
      name: input.name,
      category: input.category,
      price: input.price,
      stock_qty: stock,
    });
    if (dbError) return { error: dbErrorMessage(dbError.message) };
  }

  await writeAudit({
    actorId: ctx.profile.id,
    action: input.id ? "menu.update" : "menu.create",
    table: "menu_items",
    entityId: input.id ?? input.name,
    newValue: { ...input, stock_qty: stock },
  });
  revalidateAll();
  return { ok: input.id ? "Menu item updated." : "Menu item added." };
}

export async function setMenuItemActive(formData: FormData): Promise<void> {
  const { ctx } = await guardOwner();
  if (!ctx) return;
  const id = String(formData.get("id") ?? "");
  const active = String(formData.get("active") ?? "") === "true";
  if (!id) return;

  if (currentMode() === "demo") {
    const item = demoDb().menu.find((m) => m.id === id);
    if (!item) return;
    item.is_active = active;
  } else {
    const supabase = await supabaseServer();
    const { error } = await supabase.from("menu_items").update({ is_active: active }).eq("id", id);
    if (error) return;
  }
  await writeAudit({
    actorId: ctx.profile.id,
    action: active ? "menu.restore" : "menu.archive",
    table: "menu_items",
    entityId: id,
    newValue: { is_active: active },
  });
  revalidateAll();
}

/* ----------------------------- change own password -------------------------- */

export async function changeOwnPassword(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ctx = await getSessionContext();
  if (!ctx) return { error: "Not signed in." };
  if (!ctx.profile.is_active) return { error: "This account is deactivated." };

  const current = String(formData.get("current_password") ?? "");
  const next = String(formData.get("new_password") ?? "");
  const confirm = String(formData.get("confirm_password") ?? "");
  if (next.length < 8) return { error: "New password needs 8+ characters." };
  if (next !== confirm) return { error: "Passwords do not match." };

  if (currentMode() === "demo") {
    return { ok: "Password updated (demo mode has no auth)." };
  }

  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email) return { error: "Could not verify your account." };

  // verify current password by signing in
  const { error: signInError } = await supabase.auth.signInWithPassword({
    email: user.email,
    password: current,
  });
  if (signInError) return { error: "Current password is incorrect." };

  const { error: updateError } = await supabase.auth.updateUser({ password: next });
  if (updateError) return { error: updateError.message };
  return { ok: "Password updated." };
}

/* ---------------------------------- staff --------------------------------- */

export async function updateStaff(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ctx, error } = await guardOwner();
  if (!ctx) return { error };

  const parsed = z
    .object({
      id: z.string().min(1),
      full_name: z.string().trim().min(2, "Name is required.").max(60),
      role: z.enum(["owner", "sub_admin"]),
      max_discount_percent: z.coerce.number().min(0).max(100),
      can_apply_discount: z.boolean(),
      is_active: z.boolean(),
      new_password: z.string().optional(),
    })
    .safeParse({
      id: formData.get("id"),
      full_name: formData.get("full_name"),
      role: formData.get("role"),
      max_discount_percent: formData.get("max_discount_percent") ?? 0,
      can_apply_discount: formData.get("can_apply_discount") === "on",
      is_active: formData.get("is_active") === "on",
      new_password: (formData.get("new_password") as string) || undefined,
    });
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const input = parsed.data;

  if (input.new_password && input.new_password.length < 8) {
    return { error: "New password needs 8+ characters." };
  }

  if (input.id === ctx.profile.id) {
    if (input.role !== "owner") return { error: "You cannot remove your own owner role." };
    if (!input.is_active) return { error: "You cannot deactivate your own account." };
  }

  if (currentMode() === "demo") {
    const profile = demoDb().profiles.find((p) => p.id === input.id);
    if (!profile) return { error: "Staff member not found." };
    const old = { ...profile };
    Object.assign(profile, {
      full_name: input.full_name,
      role: input.role,
      max_discount_percent: input.max_discount_percent,
      can_apply_discount: input.can_apply_discount,
      is_active: input.is_active,
    });
    await writeAudit({
      actorId: ctx.profile.id,
      action: input.new_password ? "staff.password_change" : "staff.update",
      table: "profiles",
      entityId: profile.id,
      oldValue: old,
      newValue: { ...input, new_password: input.new_password ? "***" : undefined },
    });
  } else {
    const supabase = await supabaseServer();
    const { error: dbError } = await supabase
      .from("profiles")
      .update({
        full_name: input.full_name,
        role: input.role,
        max_discount_percent: input.max_discount_percent,
        can_apply_discount: input.can_apply_discount,
        is_active: input.is_active,
      })
      .eq("id", input.id);
    if (dbError) return { error: dbErrorMessage(dbError.message) };
    if (input.new_password) {
      const admin = supabaseAdmin();
      if (!admin) {
        return { error: "SUPABASE_SERVICE_ROLE_KEY is not set; cannot change password." };
      }
      const { error: pwError } = await admin.auth.admin.updateUserById(input.id, {
        password: input.new_password,
      });
      if (pwError) return { error: pwError.message };
    }
    await writeAudit({
      actorId: ctx.profile.id,
      action: "staff.update",
      table: "profiles",
      entityId: input.id,
      newValue: { ...input, new_password: input.new_password ? "***" : undefined },
    });
  }

  revalidateAll();
  return { ok: "Staff account updated." };
}

export async function inviteStaff(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ctx, error } = await guardOwner();
  if (!ctx) return { error };

  const parsed = z
    .object({
      email: z.string().trim().email("Enter a valid email."),
      full_name: z.string().trim().min(2, "Name is required.").max(60),
      password: z.string().min(8, "Temporary password needs 8+ characters."),
      role: z.enum(["owner", "sub_admin"]),
      max_discount_percent: z.coerce.number().min(0).max(100),
    })
    .safeParse({
      email: formData.get("email"),
      full_name: formData.get("full_name"),
      password: formData.get("password"),
      role: formData.get("role"),
      max_discount_percent: formData.get("max_discount_percent") ?? 10,
    });
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const input = parsed.data;

  if (currentMode() === "demo") {
    const db = demoDb();
    if (db.profiles.some((p) => p.email?.toLowerCase() === input.email.toLowerCase())) {
      return { error: "A staff account with that email already exists." };
    }
    db.profiles.push({
      id: demoId("demo"),
      full_name: input.full_name,
      role: input.role,
      max_discount_percent: input.max_discount_percent,
      can_apply_discount: true,
      is_active: true,
      created_at: NOW(),
      email: input.email,
    });
    await writeAudit({
      actorId: ctx.profile.id,
      action: "staff.invite",
      table: "profiles",
      entityId: input.email,
      newValue: { email: input.email, role: input.role },
    });
    revalidateAll();
    return { ok: "Staff account created (demo)." };
  }

  const admin = supabaseAdmin();
  if (!admin) {
    return {
      error:
        "SUPABASE_SERVICE_ROLE_KEY is not set. Add it to .env.local to invite staff from here, or create the user in Supabase → Authentication.",
    };
  }

  const { data: created, error: authError } = await admin.auth.admin.createUser({
    email: input.email,
    password: input.password,
    email_confirm: true,
    user_metadata: { full_name: input.full_name },
  });
  if (authError || !created.user) {
    return { error: authError?.message ?? "Could not create the auth user." };
  }

  const { error: profileError } = await admin.from("profiles").upsert({
    id: created.user.id,
    full_name: input.full_name,
    role: input.role,
    max_discount_percent: input.max_discount_percent,
    can_apply_discount: true,
    is_active: true,
  });
  if (profileError) return { error: dbErrorMessage(profileError.message) };

  await writeAudit({
    actorId: ctx.profile.id,
    action: "staff.invite",
    table: "profiles",
    entityId: created.user.id,
    newValue: { email: input.email, role: input.role },
  });
  revalidateAll();
  return { ok: `Staff account created for ${input.email}.` };
}
