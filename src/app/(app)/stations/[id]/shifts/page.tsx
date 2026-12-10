import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { SHIFT_STATUS_LABELS, todayDakar, type ShiftStatus } from "@/lib/format";
import { failTo } from "@/lib/flash";
import { ErrorBanner } from "@/components/ErrorBanner";
import { SubmitButton } from "@/components/SubmitButton";

async function openShift(stationId: string, form: FormData) {
  "use server";
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("open_shift", {
    p_station_id: stationId,
    p_slot_id: String(form.get("slot_id")),
    p_business_date: String(form.get("business_date")),
  });
  if (error) failTo(`/stations/${stationId}/shifts`, error.message);
  redirect(`/shifts/${data}`);
}

async function addAttendant(stationId: string, form: FormData) {
  "use server";
  const supabase = await createClient();
  const { data: st } = await supabase.from("stations").select("company_id").eq("id", stationId).single();
  const { error } = await supabase.from("attendants").insert({
    company_id: st!.company_id,
    station_id: stationId,
    full_name: String(form.get("full_name")).trim(),
    phone: String(form.get("phone") ?? "").trim() || null,
  });
  if (error) failTo(`/stations/${stationId}/shifts`, error.message);
  revalidatePath(`/stations/${stationId}/shifts`);
}

async function toggleAttendant(stationId: string, id: string, active: boolean) {
  "use server";
  const supabase = await createClient();
  const { error } = await supabase.from("attendants").update({ is_active: active }).eq("id", id);
  if (error) failTo(`/stations/${stationId}/shifts`, error.message);
  revalidatePath(`/stations/${stationId}/shifts`);
}

export default async function StationShiftsPage(props: PageProps<"/stations/[id]/shifts">) {
  const { id } = await props.params;
  const { erreur } = await props.searchParams;
  const { supabase, now } = await requireSession();

  const { data: station } = await supabase.from("stations").select("id, name").eq("id", id).maybeSingle();
  if (!station) notFound();

  const [{ data: slots }, { data: shifts }, { data: attendants }, { data: canManage }] = await Promise.all([
    supabase.from("shift_slots").select("id, name, start_time, end_time").eq("station_id", id).eq("is_active", true).order("position"),
    supabase.from("shifts").select("id, business_date, status, opened_at, shift_slots(name)").eq("station_id", id)
      .order("business_date", { ascending: false }).order("opened_at", { ascending: false }).limit(30),
    supabase.from("attendants").select("id, full_name, phone, is_active").eq("station_id", id).order("full_name"),
    supabase.rpc("can_manage_station_rpc", { p_station_id: id }),
  ]);
  const open = shifts?.find((s) => s.status === "open");

  return (
    <>
      <Link href={`/stations/${id}`} className="text-sm text-blue-700">← {station.name}</Link>
      <h1 className="text-2xl font-bold">Shifts · {station.name}</h1>
      <ErrorBanner message={erreur} />

      {open ? (
        <Link href={`/shifts/${open.id}`} className="card block bg-emerald-50 ring-emerald-300">
          <p className="font-semibold text-emerald-900">Shift en cours : {(open.shift_slots as unknown as { name: string })?.name} du {open.business_date}</p>
          <p className="text-sm text-emerald-800">Continuer la saisie →</p>
        </Link>
      ) : (
        <form action={openShift.bind(null, id)} className="card flex flex-wrap items-end gap-2">
          <label><span className="label">Shift</span>
            <select name="slot_id" className="input">
              {slots?.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.start_time.slice(0, 5)}–{s.end_time.slice(0, 5)})</option>)}
            </select></label>
          <label><span className="label">Date</span><input type="date" name="business_date" defaultValue={todayDakar(now)} className="input" /></label>
          <button className="btn-primary">Ouvrir le shift</button>
        </form>
      )}

      <section className="card space-y-2">
        <h2 className="font-semibold">Historique</h2>
        {!shifts?.length && <p className="text-sm text-slate-600">Aucun shift.</p>}
        <ul className="divide-y">
          {shifts?.map((s) => (
            <li key={s.id}>
              <Link href={`/shifts/${s.id}`} className="flex justify-between py-2 hover:bg-slate-50">
                <span>{s.business_date} · {(s.shift_slots as unknown as { name: string })?.name}</span>
                <span className={s.status === "validated" ? "text-emerald-700" : s.status === "closed" ? "text-amber-700" : "text-blue-700"}>
                  {SHIFT_STATUS_LABELS[s.status as ShiftStatus]}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="card space-y-2">
        <h2 className="font-semibold">Pistards</h2>
        <ul className="divide-y">
          {attendants?.map((a) => (
            <li key={a.id} className="flex items-center justify-between py-2">
              <span>{a.full_name} {a.phone && <span className="text-sm text-slate-500">· {a.phone}</span>} {!a.is_active && <span className="text-xs text-slate-500">inactif</span>}</span>
              {canManage && (
                <form action={toggleAttendant.bind(null, id, a.id, !a.is_active)}>
                  <button className="btn-secondary">{a.is_active ? "Désactiver" : "Réactiver"}</button>
                </form>
              )}
            </li>
          ))}
        </ul>
        {canManage && (
          <form action={addAttendant.bind(null, id)} className="flex flex-wrap items-end gap-2 border-t pt-3">
            <label><span className="label">Nom</span><input name="full_name" required className="input" /></label>
            <label><span className="label">Téléphone</span><input name="phone" type="tel" className="input" /></label>
            <SubmitButton className="btn-secondary mb-0.5">+ Pistard</SubmitButton>
          </form>
        )}
      </section>
    </>
  );
}
