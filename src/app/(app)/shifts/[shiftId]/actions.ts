"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { parseNumber } from "@/lib/format";
import { failTo } from "@/lib/flash";
import { humanizeDbError } from "@/lib/errors";

const path = (id: string) => `/shifts/${id}`;

type Db = Awaited<ReturnType<typeof createClient>>;
/** Données d'un formulaire, sous forme sérialisable (pour la file hors ligne). */
export type Fields = Record<string, string>;

const fieldsOf = (form: FormData): Fields =>
  Object.fromEntries([...form.entries()].map(([k, v]) => [k, String(v)]));

/** Enregistre une relève d'index. Renvoie un message d'erreur ou null. */
async function applyReading(supabase: Db, readingId: string, f: Fields): Promise<string | null> {
  const update: Record<string, unknown> = {
    attendant_id: f.attendant_id || null,
    end_index: parseNumber(f.end_index ?? null),
    returns_l: parseNumber(f.returns_l ?? null) ?? 0,
  };
  if (f.start_index !== undefined) {
    const start = parseNumber(f.start_index);
    const reason = (f.start_corrected_reason ?? "").trim();
    const prev = parseNumber(f.start_index_prev ?? null);
    if (start !== null && start !== prev) {
      if (!reason) return "Indiquez le motif de la correction de l'index de début.";
      update.start_index = start;
      update.start_corrected_reason = reason;
    }
  }
  const { error } = await supabase.from("meter_readings").update(update).eq("id", readingId);
  return error ? humanizeDbError(error.message) : null;
}

/** Ajoute un versement. L'id vient du client : rejouer deux fois ne crée pas de doublon. */
async function applyPayment(supabase: Db, shiftId: string, f: Fields): Promise<string | null> {
  const amount = parseNumber(f.amount ?? null);
  if (!amount || amount <= 0) return "Montant invalide.";
  const { data: shift } = await supabase.from("shifts").select("company_id, station_id").eq("id", shiftId).maybeSingle();
  if (!shift) return "Shift introuvable ou accès refusé.";
  const { error } = await supabase.from("payments").insert({
    ...(f.id ? { id: f.id } : {}),
    company_id: shift.company_id,
    station_id: shift.station_id,
    shift_id: shiftId,
    attendant_id: f.attendant_id,
    method: f.method,
    amount: Math.round(amount),
    reference: (f.reference ?? "").trim() || null,
    is_partial: f.is_partial === "on",
  });
  if (error?.code === "23505" && f.id) return null; // déjà synchronisé
  return error ? humanizeDbError(error.message) : null;
}

export async function saveReading(shiftId: string, readingId: string, form: FormData) {
  const err = await applyReading(await createClient(), readingId, fieldsOf(form));
  if (err) failTo(path(shiftId), err);
  revalidatePath(path(shiftId));
}

export async function addPayment(shiftId: string, form: FormData) {
  const err = await applyPayment(await createClient(), shiftId, fieldsOf(form));
  if (err) failTo(path(shiftId), err);
  revalidatePath(path(shiftId));
}

export type QueuedOp = {
  key: string;
  kind: "reading" | "payment";
  shiftId: string;
  readingId?: string;
  fields: Fields;
};

/** Rejoue les saisies faites hors ligne, dans l'ordre. Renvoie l'erreur de chacune (null = ok). */
export async function replayQueue(ops: QueuedOp[]): Promise<Record<string, string | null>> {
  const supabase = await createClient();
  const results: Record<string, string | null> = {};
  for (const op of ops.slice(0, 200)) {
    results[op.key] = op.kind === "reading"
      ? await applyReading(supabase, String(op.readingId), op.fields)
      : await applyPayment(supabase, op.shiftId, op.fields);
  }
  for (const id of new Set(ops.map((o) => o.shiftId))) revalidatePath(path(id));
  return results;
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
