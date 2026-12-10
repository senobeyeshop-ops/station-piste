"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { parseNumber } from "@/lib/format";
import { parseCalibration } from "@/lib/calibration";
import { failTo } from "@/lib/flash";

async function stationCtx(stationId: string) {
  const supabase = await createClient();
  const { data: station, error } = await supabase
    .from("stations").select("id, company_id").eq("id", stationId).single();
  if (error || !station) failTo("/stations", "Station introuvable ou accès refusé.");
  return { supabase, station };
}

function done(stationId: string, error: { message: string } | null) {
  if (error) failTo(`/stations/${stationId}`, error.message);
  revalidatePath(`/stations/${stationId}`);
}

function text(form: FormData, key: string) {
  const v = String(form.get(key) ?? "").trim();
  return v === "" ? null : v;
}

export async function updateStation(stationId: string, form: FormData) {
  const { supabase } = await stationCtx(stationId);
  const { error } = await supabase.from("stations").update({
    name: text(form, "name")!,
    brand: text(form, "brand"),
    city: text(form, "city"),
    address: text(form, "address"),
    tank_variance_alert: parseNumber(form.get("tank_variance_alert")) ?? 0.5,
  }).eq("id", stationId);
  done(stationId, error);
}

export async function saveShiftSlot(stationId: string, form: FormData) {
  const { supabase, station } = await stationCtx(stationId);
  const row = {
    company_id: station.company_id,
    station_id: stationId,
    name: text(form, "name")!,
    start_time: text(form, "start_time")!,
    end_time: text(form, "end_time")!,
    position: Number(form.get("position") ?? 0),
    is_active: form.get("is_active") === "on",
  };
  const id = text(form, "id");
  const { error } = id
    ? await supabase.from("shift_slots").update(row).eq("id", id)
    : await supabase.from("shift_slots").insert({ ...row, is_active: true });
  done(stationId, error);
}

export async function addPrice(stationId: string, form: FormData) {
  const { supabase, station } = await stationCtx(stationId);
  const price = parseNumber(form.get("price_per_liter"));
  if (!price || price <= 0) failTo(`/stations/${stationId}`, "Prix invalide.");
  const from = text(form, "effective_from");
  const { error } = await supabase.from("prices").insert({
    company_id: station.company_id,
    station_id: stationId,
    product_id: text(form, "product_id")!,
    price_per_liter: Math.round(price),
    ...(from ? { effective_from: new Date(from).toISOString() } : {}),
  });
  done(stationId, error);
}

export async function addTank(stationId: string, form: FormData) {
  const { supabase, station } = await stationCtx(stationId);
  const { error } = await supabase.from("tanks").insert({
    company_id: station.company_id,
    station_id: stationId,
    product_id: text(form, "product_id")!,
    name: text(form, "name")!,
    capacity_l: parseNumber(form.get("capacity_l"))!,
    low_stock_l: parseNumber(form.get("low_stock_l")) ?? 0,
  });
  done(stationId, error);
}

export async function saveCalibration(stationId: string, form: FormData) {
  const { supabase } = await stationCtx(stationId);
  const tankId = text(form, "tank_id")!;
  let rows: ReturnType<typeof parseCalibration> = [];
  try {
    rows = parseCalibration(String(form.get("calibration") ?? ""));
  } catch (e) {
    failTo(`/stations/${stationId}`, `Table de barrage : ${(e as Error).message}`);
  }
  const del = await supabase.from("tank_calibrations").delete().eq("tank_id", tankId);
  if (del.error) failTo(`/stations/${stationId}`, del.error.message);
  const { error } = rows.length
    ? await supabase.from("tank_calibrations").insert(rows.map((r) => ({ ...r, tank_id: tankId })))
    : { error: null };
  done(stationId, error);
}

export async function addPump(stationId: string, form: FormData) {
  const { supabase, station } = await stationCtx(stationId);
  const { error } = await supabase.from("pumps").insert({
    company_id: station.company_id,
    station_id: stationId,
    name: text(form, "name")!,
  });
  done(stationId, error);
}

export async function addNozzle(stationId: string, form: FormData) {
  const { supabase, station } = await stationCtx(stationId);
  const { error } = await supabase.from("nozzles").insert({
    company_id: station.company_id,
    station_id: stationId,
    pump_id: text(form, "pump_id")!,
    tank_id: text(form, "tank_id")!,
    name: text(form, "name")!,
    initial_index: parseNumber(form.get("initial_index")) ?? 0,
  });
  done(stationId, error);
}
