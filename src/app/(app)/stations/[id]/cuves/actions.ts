"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { parseNumber } from "@/lib/format";
import { failTo } from "@/lib/flash";

const path = (id: string) => `/stations/${id}/cuves`;

async function ctx(stationId: string) {
  const supabase = await createClient();
  const { data: st } = await supabase.from("stations").select("company_id").eq("id", stationId).single();
  if (!st) failTo(path(stationId), "Station introuvable");
  return { supabase, companyId: st.company_id as string };
}

/** datetime-local (heure de Dakar = UTC) -> ISO ; vide = maintenant */
function when(form: FormData, key: string) {
  const v = String(form.get(key) ?? "");
  return v ? { [key]: new Date(`${v}Z`).toISOString() } : {};
}

export async function addDip(stationId: string, form: FormData) {
  const { supabase, companyId } = await ctx(stationId);
  const { error } = await supabase.from("tank_dips").insert({
    company_id: companyId,
    station_id: stationId,
    tank_id: String(form.get("tank_id")),
    height_cm: parseNumber(form.get("height_cm")),
    volume_l: parseNumber(form.get("volume_l")),
    water_cm: parseNumber(form.get("water_cm")),
    note: String(form.get("note") ?? "").trim() || null,
    ...when(form, "measured_at"),
  });
  if (error) failTo(path(stationId), error.message);
  revalidatePath(path(stationId));
}

export async function addDelivery(stationId: string, form: FormData) {
  const { supabase, companyId } = await ctx(stationId);
  const invoiced = parseNumber(form.get("invoiced_l"));
  if (!invoiced || invoiced <= 0) failTo(path(stationId), "Quantité facturée invalide.");
  const { error } = await supabase.from("deliveries").insert({
    company_id: companyId,
    station_id: stationId,
    tank_id: String(form.get("tank_id")),
    supplier: String(form.get("supplier") ?? "").trim() || null,
    delivery_note_number: String(form.get("delivery_note_number") ?? "").trim() || null,
    invoiced_l: invoiced,
    dip_before_id: String(form.get("dip_before_id") ?? "") || null,
    dip_after_id: String(form.get("dip_after_id") ?? "") || null,
    measured_l_manual: parseNumber(form.get("measured_l_manual")),
    note: String(form.get("note") ?? "").trim() || null,
    ...when(form, "delivered_at"),
  });
  if (error) failTo(path(stationId), error.message);
  revalidatePath(path(stationId));
}
