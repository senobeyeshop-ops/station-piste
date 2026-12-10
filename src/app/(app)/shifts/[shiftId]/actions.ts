"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { parseNumber } from "@/lib/format";
import { failTo } from "@/lib/flash";

const path = (id: string) => `/shifts/${id}`;

export async function saveReading(shiftId: string, readingId: string, form: FormData) {
  const supabase = await createClient();
  const startRaw = form.get("start_index");
  const update: Record<string, unknown> = {
    attendant_id: String(form.get("attendant_id") ?? "") || null,
    end_index: parseNumber(form.get("end_index")),
    returns_l: parseNumber(form.get("returns_l")) ?? 0,
  };
  if (startRaw !== null) {
    const start = parseNumber(startRaw);
    const reason = String(form.get("start_corrected_reason") ?? "").trim();
    const prev = parseNumber(form.get("start_index_prev"));
    if (start !== null && start !== prev) {
      if (!reason) failTo(path(shiftId), "Indiquez le motif de la correction de l'index de début.");
      update.start_index = start;
      update.start_corrected_reason = reason;
    }
  }
  const { error } = await supabase.from("meter_readings").update(update).eq("id", readingId);
  if (error) failTo(path(shiftId), error.message);
  revalidatePath(path(shiftId));
}

export async function addPayment(shiftId: string, form: FormData) {
  const supabase = await createClient();
  const { data: shift } = await supabase.from("shifts").select("company_id, station_id").eq("id", shiftId).single();
  const amount = parseNumber(form.get("amount"));
  if (!amount || amount <= 0) failTo(path(shiftId), "Montant invalide.");
  const { error } = await supabase.from("payments").insert({
    company_id: shift!.company_id,
    station_id: shift!.station_id,
    shift_id: shiftId,
    attendant_id: String(form.get("attendant_id")),
    method: String(form.get("method")),
    amount: Math.round(amount),
    reference: String(form.get("reference") ?? "").trim() || null,
    is_partial: form.get("is_partial") === "on",
  });
  if (error) failTo(path(shiftId), error.message);
  revalidatePath(path(shiftId));
}

export async function deletePayment(shiftId: string, paymentId: string) {
  const supabase = await createClient();
  const { error } = await supabase.from("payments").delete().eq("id", paymentId);
  if (error) failTo(path(shiftId), error.message);
  revalidatePath(path(shiftId));
}

export async function closeShift(shiftId: string) {
  const supabase = await createClient();
  const { error } = await supabase.rpc("close_shift", { p_shift_id: shiftId });
  if (error) failTo(path(shiftId), error.message);
  revalidatePath(path(shiftId));
}

export async function reopenShift(shiftId: string) {
  const supabase = await createClient();
  const { error } = await supabase.rpc("reopen_shift", { p_shift_id: shiftId });
  if (error) failTo(path(shiftId), error.message);
  revalidatePath(path(shiftId));
}

export async function saveDecision(shiftId: string, attendantId: string, form: FormData) {
  const supabase = await createClient();
  const { data: shift } = await supabase.from("shifts").select("company_id, station_id").eq("id", shiftId).single();
  const { error } = await supabase.from("shift_variance_decisions").upsert({
    shift_id: shiftId,
    station_id: shift!.station_id,
    company_id: shift!.company_id,
    attendant_id: attendantId,
    charged_amount: Math.round(parseNumber(form.get("charged_amount")) ?? 0),
    comment: String(form.get("comment") ?? "").trim() || null,
  });
  if (error) failTo(path(shiftId), error.message);
  revalidatePath(path(shiftId));
}

export async function validateShift(shiftId: string, form: FormData) {
  const supabase = await createClient();
  const { error } = await supabase.rpc("validate_shift", {
    p_shift_id: shiftId,
    p_note: String(form.get("note") ?? "").trim() || null,
  });
  if (error) failTo(path(shiftId), error.message);
  revalidatePath(path(shiftId));
}
