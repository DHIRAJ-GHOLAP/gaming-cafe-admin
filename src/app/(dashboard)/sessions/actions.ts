"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { currentMode, getSessionContext, listSessions } from "@/lib/data";
import { demoDb, demoId } from "@/lib/demo/store";
import { supabaseServer } from "@/lib/supabase/server";
import { computeCharges, formatMoney, parseTs } from "@/lib/billing";
import type { Session } from "@/types/database";

export interface ActionState {
  ok?: string;
  error?: string;
}

const NOW = () => new Date().toISOString();

async function guardStaff() {
  const ctx = await getSessionContext();
  if (!ctx) return { ctx: null, error: "Not signed in." as const };
  if (!ctx.profile.is_active) return { ctx: null, error: "This account is deactivated." as const };
  return { ctx, error: null };
}

function dbErrorMessage(message: string): string {
  if (message.includes("row-level security") || message.includes("42501")) {
    return "Blocked by database policy (RLS). Sign in as staff.";
  }
  return message;
}

export async function startSession(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { ctx, error } = await guardStaff();
  if (!ctx) return { error };

  const stationId = String(formData.get("station_id") ?? "");
  const phone = String(formData.get("customer_phone") ?? "").trim();
  const name = String(formData.get("customer_name") ?? "").trim();
  const extraControllers = Number(formData.get("extra_controllers") ?? 0) || 0;
  const playerCount = Math.max(1, Number(formData.get("player_count") ?? 1) || 1);
  const expectedMinutesRaw = String(formData.get("expected_minutes") ?? "").trim();
  const gameIds = formData.getAll("game_ids").map(String).filter(Boolean);
  const notes = String(formData.get("notes") ?? "").trim();

  if (!stationId) return { error: "Station is required." };
  if (!phone) return { error: "Customer phone is required." };

  // ensure customer exists
  if (currentMode() === "demo") {
    const db = demoDb();
    if (!db.customers.some((c) => c.phone === phone)) {
      db.customers.push({ phone, name: name || null, notes: null, created_at: NOW() });
    } else if (name) {
      const c = db.customers.find((c) => c.phone === phone);
      if (c && !c.name) c.name = name;
    }
    const station = db.stations.find((s) => s.id === stationId);
    if (!station) return { error: "Station not found." };
    const live = db.sessions.find((s) => s.station_id === stationId && (s.status === "active" || s.status === "paused"));
    if (live) return { error: "This station already has a live session." };
    const selectedGames = db.games.filter((g) => gameIds.includes(g.id));
    const specialRates = selectedGames
      .map((g) => g.special_rate)
      .filter((r): r is number => r != null);
    const gameRateSnapshot = specialRates.length ? Math.max(...specialRates) : null;
    const expectedEnd =
      expectedMinutesRaw && Number(expectedMinutesRaw) > 0
        ? new Date(Date.now() + Number(expectedMinutesRaw) * 60_000).toISOString()
        : null;
    db.sessions.push({
      id: demoId("ss"),
      station_id: stationId,
      customer_phone: phone,
      customer_name: name || null,
      started_at: NOW(),
      expected_end_at: expectedEnd,
      actual_end_at: null,
      paused_at: null,
      total_paused_seconds: 0,
      status: "active",
      hourly_rate_snapshot: station.hourly_rate,
      multiplayer_rate_snapshot: station.multiplayer_rate,
      extra_controllers: extraControllers,
      extra_controller_rate_snapshot: station.extra_controller_rate,
      player_count: playerCount,
      game_rate_snapshot: gameRateSnapshot,
      game_ids: gameIds,
      discount_type: "flat",
      discount_value: 0,
      discount_reason: null,
      gaming_subtotal: 0,
      food_subtotal: 0,
      final_total: 0,
      amount_paid: 0,
      notes: notes || null,
      created_by: ctx.profile.id,
      closed_by: null,
      group_id: null,
      payment_mode: null,
      created_at: NOW(),
    });
  } else {
    const supabase = await supabaseServer();
    // upsert customer
    await supabase.from("customers").upsert({ phone, name: name || null }, { onConflict: "phone" });
    const { data: station } = await supabase
      .from("stations")
      .select("hourly_rate, multiplayer_rate, extra_controller_rate")
      .eq("id", stationId)
      .maybeSingle<{ hourly_rate: number; multiplayer_rate: number; extra_controller_rate: number }>();
    if (!station) return { error: "Station not found." };
    let gameRateSnapshot: number | null = null;
    if (gameIds.length) {
      const { data: gameRows } = await supabase
        .from("games_catalog")
        .select("special_rate")
        .in("id", gameIds);
      const rates = (gameRows ?? [])
        .map((g: { special_rate: number | null }) => g.special_rate)
        .filter((r): r is number => r != null);
      gameRateSnapshot = rates.length ? Math.max(...rates) : null;
    }
    const expectedEnd =
      expectedMinutesRaw && Number(expectedMinutesRaw) > 0
        ? new Date(Date.now() + Number(expectedMinutesRaw) * 60_000).toISOString()
        : null;
    const { error: dbError } = await supabase.from("sessions").insert({
      station_id: stationId,
      customer_phone: phone,
      customer_name: name || null,
      started_at: NOW(),
      expected_end_at: expectedEnd,
      hourly_rate_snapshot: station.hourly_rate,
      multiplayer_rate_snapshot: station.multiplayer_rate,
      extra_controllers: extraControllers,
      extra_controller_rate_snapshot: station.extra_controller_rate,
      player_count: playerCount,
      game_rate_snapshot: gameRateSnapshot,
      game_ids: gameIds,
      notes: notes || null,
      created_by: ctx.profile.id,
    });
    if (dbError) return { error: dbErrorMessage(dbError.message) };
  }

  revalidatePath("/");
  revalidatePath("/sessions");
  revalidatePath("/customers");
  return { ok: "Session started." };
}

export async function closeSession(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { ctx, error } = await guardStaff();
  if (!ctx) return { error };

  const sessionId = String(formData.get("session_id") ?? "");
  const discountType = (String(formData.get("discount_type") ?? "flat") as "flat" | "percent");
  const discountValue = Number(formData.get("discount_value") ?? 0) || 0;
  const discountReason = String(formData.get("discount_reason") ?? "").trim();
  const paymentMode = String(formData.get("payment_mode") ?? "cash") as Session["payment_mode"];
  const groupWith = formData.getAll("group_with").map(String).filter(Boolean);

  if (!sessionId) return { error: "Session is required." };

  const session = await (async () => {
    if (currentMode() === "demo") return demoDb().sessions.find((s) => s.id === sessionId) ?? null;
    const supabase = await supabaseServer();
    const { data } = await supabase.from("sessions").select("*").eq("id", sessionId).maybeSingle<Session>();
    return data ?? null;
  })();
  if (!session) return { error: "Session not found." };
  if (session.status === "completed" || session.status === "cancelled") {
    return { error: "Session is already closed." };
  }

  const groupId = groupWith.length ? (session.group_id ?? `grp-${Date.now()}`) : session.group_id;

  const all = groupWith.length ? await listSessions() : [];
  const selected = all.filter((s) => groupWith.includes(s.id));
  const groupMembers: Session[] = groupWith.length ? [session, ...selected] : [];

  const closeSingle = async (target: Session, isPayer: boolean, now: string, groupTotal?: number) => {
    const charges = computeCharges(
      { ...target, actual_end_at: now, discount_type: discountType, discount_value: discountValue },
      Date.parse(now),
    );
    const paid = isPayer ? (groupTotal ?? charges.net) : 0;

    if (currentMode() === "demo") {
      const row = demoDb().sessions.find((x) => x.id === target.id);
      if (!row) return;
      row.actual_end_at = now;
      row.status = "completed";
      if (isPayer) {
        row.discount_type = discountType;
        row.discount_value = discountValue;
        row.discount_reason = discountReason || null;
        row.payment_mode = paymentMode;
      }
      row.gaming_subtotal = charges.gaming + charges.controllers;
      row.food_subtotal = charges.food;
      row.final_total = charges.net;
      row.amount_paid = paid;
      row.closed_by = ctx.profile.id;
      row.group_id = groupId;
    } else {
      const supabase = await supabaseServer();
      const update: Record<string, unknown> = {
        actual_end_at: now,
        status: "completed",
        gaming_subtotal: charges.gaming + charges.controllers,
        food_subtotal: charges.food,
        final_total: charges.net,
        amount_paid: paid,
        closed_by: ctx.profile.id,
        group_id: groupId,
      };
      if (isPayer) {
        update.discount_type = discountType;
        update.discount_value = discountValue;
        update.discount_reason = discountReason || null;
        update.payment_mode = paymentMode;
      }
      await supabase.from("sessions").update(update).eq("id", target.id);
    }
  };

  if (groupMembers.length) {
    const now = NOW();
    const groupTotal = groupMembers.reduce((sum, s) => {
      const c = computeCharges(
        { ...s, actual_end_at: now, discount_type: discountType, discount_value: discountValue },
        Date.parse(now),
      );
      return sum + c.net;
    }, 0);
    for (const s of groupMembers) {
      const isPayer = s.id === sessionId;
      await closeSingle(s, isPayer, now, isPayer ? groupTotal : undefined);
    }
  } else {
    await closeSingle(session, true, NOW());
  }

  revalidatePath("/");
  revalidatePath("/sessions");
  revalidatePath("/customers");
  return { ok: groupMembers.length ? `Group of ${groupMembers.length} sessions closed.` : "Session closed." };
}

export async function extendSession(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { ctx, error } = await guardStaff();
  if (!ctx) return { error };

  const sessionId = String(formData.get("session_id") ?? "");
  const extraMinutes = Number(formData.get("extra_minutes") ?? 0) || 0;
  if (!sessionId) return { error: "Session is required." };
  if (extraMinutes <= 0) return { error: "Enter minutes to extend." };

  const session = await (async () => {
    if (currentMode() === "demo") return demoDb().sessions.find((s) => s.id === sessionId) ?? null;
    const supabase = await supabaseServer();
    const { data } = await supabase.from("sessions").select("*").eq("id", sessionId).maybeSingle<Session>();
    return data ?? null;
  })();
  if (!session) return { error: "Session not found." };
  if (session.status === "completed" || session.status === "cancelled") {
    return { error: "Session is already closed." };
  }

  const now = Date.now();
  const base = parseTs(session.expected_end_at) ?? now;
  const newEnd = new Date(Math.max(base, now) + extraMinutes * 60_000).toISOString();

  // Extension billing: multiplayer sessions charge the multiplayer rate per player.
  const playerCount = Math.max(1, Number(session.player_count ?? 1) || 1);
  const multiplayerRate = Number(session.multiplayer_rate_snapshot ?? session.hourly_rate_snapshot ?? 0);
  const extensionSeconds = extraMinutes * 60;
  const extensionCost =
    playerCount > 1
      ? extensionSeconds / 3600 * multiplayerRate * playerCount
      : extensionSeconds / 3600 * multiplayerRate;

  if (currentMode() === "demo") {
    const row = demoDb().sessions.find((s) => s.id === sessionId);
    if (row) {
      row.expected_end_at = newEnd;
      row.gaming_subtotal = Math.round((Number(row.gaming_subtotal ?? 0) + extensionCost) * 100) / 100;
      row.final_total = Math.round((Number(row.final_total ?? 0) + extensionCost) * 100) / 100;
    }
  } else {
    const supabase = await supabaseServer();
    const extensionAmount = Math.round(extensionCost * 100) / 100;
    const { error: dbError } = await supabase
      .from("sessions")
      .update({
        expected_end_at: newEnd,
        gaming_subtotal: (Number(session.gaming_subtotal ?? 0) + extensionAmount).toString(),
        final_total: (Number(session.final_total ?? 0) + extensionAmount).toString(),
      })
      .eq("id", sessionId);
    if (dbError) return { error: dbErrorMessage(dbError.message) };
  }

  revalidatePath("/");
  revalidatePath("/sessions");
  return { ok: `Extended by ${extraMinutes} minutes. Extension cost ${formatMoney(extensionCost, "₹").replace("₹", "")}₹.` };
}

export async function addFood(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { ctx, error } = await guardStaff();
  if (!ctx) return { error };

  const sessionId = String(formData.get("session_id") ?? "");
  const menuItemId = String(formData.get("menu_item_id") ?? "");
  const qty = Number(formData.get("qty") ?? 1) || 1;

  if (!sessionId || !menuItemId || qty <= 0) return { error: "Invalid input." };

  if (currentMode() === "demo") {
    const db = demoDb();
    const session = db.sessions.find((s) => s.id === sessionId);
    const item = db.menu.find((m) => m.id === menuItemId);
    if (!session || !item) return { error: "Not found." };
    const lineTotal = item.price * qty;
    db.foodOrders.push({
      id: demoId("fo"),
      session_id: sessionId,
      menu_item_id: menuItemId,
      item_name_snapshot: item.name,
      qty,
      unit_price_snapshot: item.price,
      line_total: Math.round(lineTotal * 100) / 100,
      created_at: NOW(),
    });
    session.food_subtotal = Math.round((session.food_subtotal + lineTotal) * 100) / 100;
    if (item.stock_qty !== null) {
      item.stock_qty = Math.max(0, item.stock_qty - qty);
    }
  } else {
    const supabase = await supabaseServer();
    const { data: item } = await supabase
      .from("menu_items")
      .select("price, stock_qty")
      .eq("id", menuItemId)
      .maybeSingle<{ price: number; stock_qty: number | null }>();
    if (!item) return { error: "Menu item not found." };
    const { error: dbError } = await supabase.from("session_food_orders").insert({
      session_id: sessionId,
      menu_item_id: menuItemId,
      item_name_snapshot: String(formData.get("item_name") ?? ""),
      qty,
      unit_price_snapshot: item.price,
    });
    if (dbError) return { error: dbErrorMessage(dbError.message) };
    // update food_subtotal
    const { data: orders } = await supabase
      .from("session_food_orders")
      .select("line_total")
      .eq("session_id", sessionId);
    const total = (orders ?? []).reduce((s: number, o: { line_total: number }) => s + Number(o.line_total), 0);
    await supabase.from("sessions").update({ food_subtotal: total }).eq("id", sessionId);
    if (item.stock_qty !== null) {
      await supabase
        .from("menu_items")
        .update({ stock_qty: Math.max(0, item.stock_qty - qty) })
        .eq("id", menuItemId);
    }
  }

  revalidatePath("/sessions");
  revalidatePath("/customers");
  return { ok: "Food added." };
}
