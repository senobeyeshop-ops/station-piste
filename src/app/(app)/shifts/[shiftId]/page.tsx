import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSession } from "@/lib/session";
import {
  PAYMENT_LABELS, SHIFT_STATUS_LABELS, formatFcfa, formatLitres, type PaymentMethod, type ShiftStatus,
} from "@/lib/format";
import { ErrorBanner } from "@/components/ErrorBanner";
import { OfflineForm } from "@/components/offline/OfflineForm";
import {
  addPayment, closeShift, deletePayment, reopenShift, saveDecision, saveReading, validateShift,
} from "./actions";
import { SubmitButton } from "@/components/SubmitButton";

type Summary = {
  attendant_id: string; full_name: string; liters_sold: number; amount_expected: number;
  paid_cash: number; paid_wave: number; paid_orange_money: number; paid_card: number; paid_total: number; variance: number;
};

function VarianceBadge({ value }: { value: number }) {
  const v = Number(value);
  if (v === 0) return <span className="font-semibold text-emerald-700">Équilibré</span>;
  return v < 0
    ? <span className="font-semibold text-red-700">Manquant {formatFcfa(-v)}</span>
    : <span className="font-semibold text-blue-700">Excédent {formatFcfa(v)}</span>;
}

export default async function ShiftPage(props: PageProps<"/shifts/[shiftId]">) {
  const { shiftId } = await props.params;
  const { erreur } = await props.searchParams;
  const { supabase, memberships } = await requireSession();

  const { data: shift } = await supabase
    .from("shifts")
    .select("*, stations(id, name, company_id), shift_slots(name, start_time, end_time)")
    .eq("id", shiftId).maybeSingle();
  if (!shift) notFound();
  const station = shift.stations as unknown as { id: string; name: string; company_id: string };
  const slot = shift.shift_slots as unknown as { name: string; start_time: string; end_time: string };

  const [{ data: readings }, { data: attendants }, { data: payments }, { data: summary }, { data: decisions }] = await Promise.all([
    supabase.from("meter_readings")
      .select("id, nozzle_id, attendant_id, start_index, end_index, returns_l, price_per_liter, liters_sold, amount_expected, start_corrected_reason, nozzles(name, pumps(name), tanks(products(name)))")
      .eq("shift_id", shiftId),
    supabase.from("attendants").select("id, full_name").eq("station_id", station.id).eq("is_active", true).order("full_name"),
    supabase.from("payments").select("id, attendant_id, method, amount, reference, is_partial, created_at").eq("shift_id", shiftId).order("created_at"),
    supabase.from("shift_attendant_summary").select("*").eq("shift_id", shiftId).returns<Summary[]>(),
    supabase.from("shift_variance_decisions").select("attendant_id, charged_amount, comment").eq("shift_id", shiftId),
  ]);

  const roles = memberships
    .filter((m) => m.company_id === station.company_id && (m.station_id === null || m.station_id === station.id))
    .map((m) => m.role);
  const isManager = roles.includes("owner") || roles.includes("manager");
  const isOperator = isManager || roles.includes("supervisor");
  const status = shift.status as ShiftStatus;
  const canEdit = (status === "open" && isOperator) || (status === "closed" && isManager);

  type Row = NonNullable<typeof readings>[number];
  const nozzleLabel = (r: Row) => {
    const n = r.nozzles as unknown as { name: string; pumps: { name: string }; tanks: { products: { name: string } } };
    return { name: `${n.pumps.name} · ${n.name}`, product: n.tanks.products.name };
  };
  const sorted = [...(readings ?? [])].sort((a, b) => nozzleLabel(a).name.localeCompare(nozzleLabel(b).name));
  const attendantName = (id: string | null) => attendants?.find((a) => a.id === id)?.full_name ?? "—";

  // Tant qu'un index de fin manque, l'écart n'a pas de sens (attendu incomplet).
  const incomplete = (readings ?? []).some((r) => r.end_index === null);
  const totals = (summary ?? []).reduce(
    (t, s) => ({ expected: t.expected + Number(s.amount_expected), paid: t.paid + Number(s.paid_total), liters: t.liters + Number(s.liters_sold) }),
    { expected: 0, paid: 0, liters: 0 },
  );

  return (
    <>
      <Link href={`/stations/${station.id}/shifts`} className="text-sm text-blue-700">← Shifts · {station.name}</Link>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-2xl font-bold">{slot.name} du {shift.business_date}</h1>
        <span className="rounded-full bg-slate-200 px-3 py-1 text-sm font-medium">{SHIFT_STATUS_LABELS[status]}</span>
      </div>
      <ErrorBanner message={erreur} />

      {/* Totaux */}
      <section className="grid grid-cols-3 gap-2 text-center">
        <div className="card"><p className="text-xs text-slate-500">Litres vendus</p><p className="font-bold">{formatLitres(totals.liters)}</p></div>
        <div className="card"><p className="text-xs text-slate-500">Attendu</p><p className="font-bold">{formatFcfa(totals.expected)}</p></div>
        <div className="card"><p className="text-xs text-slate-500">Écart</p>
          {incomplete ? <span className="text-slate-600">Versé {formatFcfa(totals.paid)}</span> : <VarianceBadge value={totals.paid - totals.expected} />}</div>
      </section>

      {/* Index */}
      <section className="card space-y-3">
        <h2 className="font-semibold">1. Index des pistolets</h2>
        {sorted.length === 0 && <p className="text-sm text-amber-700">Aucun pistolet actif sur cette station.</p>}
        {sorted.map((r) => {
          const label = nozzleLabel(r);
          return (
            <OfflineForm key={r.id} action={saveReading.bind(null, shiftId, r.id)} kind="reading" shiftId={shiftId} readingId={r.id}
              label={`Index ${label.name}`} className="rounded-lg border p-3 space-y-2">
              <div className="flex justify-between text-sm">
                <span className="font-medium">{label.name} <span className="text-slate-500">({label.product}, {formatFcfa(r.price_per_liter)}/L)</span></span>
                {r.end_index !== null && <span>{formatLitres(Number(r.liters_sold))} · {formatFcfa(Number(r.amount_expected))}</span>}
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                <label><span className="label">Pistard</span>
                  <select name="attendant_id" defaultValue={r.attendant_id ?? ""} className="input" disabled={!canEdit}>
                    <option value="">—</option>
                    {attendants?.map((a) => <option key={a.id} value={a.id}>{a.full_name}</option>)}
                  </select></label>
                <label><span className="label">Index début</span>
                  <input name="start_index" defaultValue={String(r.start_index)} inputMode="decimal" className="input" disabled={!canEdit} />
                  <input type="hidden" name="start_index_prev" value={String(r.start_index)} /></label>
                <label><span className="label">Index fin</span>
                  <input name="end_index" defaultValue={r.end_index ?? ""} inputMode="decimal" className="input" disabled={!canEdit} /></label>
                <label><span className="label">Retours cuve (L)</span>
                  <input name="returns_l" defaultValue={String(r.returns_l)} inputMode="decimal" className="input" disabled={!canEdit} /></label>
                {canEdit && <div className="flex items-end"><SubmitButton className="btn-secondary w-full">Enregistrer</SubmitButton></div>}
              </div>
              {canEdit && (
                <input name="start_corrected_reason" defaultValue={r.start_corrected_reason ?? ""} className="input text-sm"
                  placeholder="Motif si vous corrigez l'index de début" />
              )}
              {!canEdit && r.start_corrected_reason && <p className="text-xs text-amber-700">Index de début corrigé : {r.start_corrected_reason}</p>}
            </OfflineForm>
          );
        })}
      </section>

      {/* Versements */}
      <section className="card space-y-3">
        <h2 className="font-semibold">2. Versements des pistards</h2>
        <ul className="divide-y text-sm">
          {payments?.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-2 py-2">
              <span>
                {attendantName(p.attendant_id)} · {PAYMENT_LABELS[p.method as PaymentMethod]} · <b>{formatFcfa(Number(p.amount))}</b>
                {p.reference && <span className="text-slate-500"> · réf. {p.reference}</span>}
                {p.is_partial && <span className="text-slate-500"> · dépôt en cours de shift</span>}
              </span>
              {canEdit && <form action={deletePayment.bind(null, shiftId, p.id)}><button className="text-red-700 underline">Supprimer</button></form>}
            </li>
          ))}
        </ul>
        {canEdit && (
          <OfflineForm action={addPayment.bind(null, shiftId)} kind="payment" shiftId={shiftId} label="Versement"
            className="grid grid-cols-2 gap-2 border-t pt-3 sm:grid-cols-5">
            <label><span className="label">Pistard</span>
              <select name="attendant_id" required className="input">{attendants?.map((a) => <option key={a.id} value={a.id}>{a.full_name}</option>)}</select></label>
            <label><span className="label">Moyen</span>
              <select name="method" className="input">{Object.entries(PAYMENT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <label><span className="label">Montant (FCFA)</span><input name="amount" required inputMode="numeric" className="input" /></label>
            <label><span className="label">Référence</span><input name="reference" className="input" placeholder="N° Wave / OM / TPE" /></label>
            <div className="flex flex-col justify-end gap-1">
              <label className="flex items-center gap-1 text-xs"><input type="checkbox" name="is_partial" /> dépôt en cours de shift</label>
              <SubmitButton className="btn-secondary">+ Versement</SubmitButton>
            </div>
          </OfflineForm>
        )}
      </section>

      {/* Écarts */}
      <section className="card space-y-3">
        <h2 className="font-semibold">3. Écarts par pistard</h2>
        {!summary?.length && <p className="text-sm text-slate-600">Affectez les pistolets aux pistards pour voir les écarts.</p>}
        <div className="space-y-3">
          {summary?.map((s) => {
            const d = decisions?.find((x) => x.attendant_id === s.attendant_id);
            return (
              <div key={s.attendant_id} className="rounded-lg border p-3 text-sm space-y-1">
                <div className="flex justify-between"><b>{s.full_name}</b>
                  {incomplete ? <span className="text-slate-600">Index de fin à saisir</span> : <VarianceBadge value={s.variance} />}</div>
                <p>{formatLitres(Number(s.liters_sold))} · attendu {formatFcfa(Number(s.amount_expected))} · versé {formatFcfa(Number(s.paid_total))}</p>
                <p className="text-slate-500">
                  Espèces {formatFcfa(Number(s.paid_cash))} · Wave {formatFcfa(Number(s.paid_wave))} · OM {formatFcfa(Number(s.paid_orange_money))} · Carte {formatFcfa(Number(s.paid_card))}
                </p>
                {d && <p className="text-amber-800">Imputé : {formatFcfa(Number(d.charged_amount))}{d.comment && ` · ${d.comment}`}</p>}
                {isManager && status === "closed" && Number(s.variance) < 0 && (
                  <form action={saveDecision.bind(null, shiftId, s.attendant_id)} className="flex flex-wrap items-end gap-2 pt-1">
                    <label className="w-36"><span className="label">Montant imputé</span>
                      <input name="charged_amount" defaultValue={d?.charged_amount ?? -Number(s.variance)} inputMode="numeric" className="input" /></label>
                    <label className="flex-1"><span className="label">Commentaire</span><input name="comment" defaultValue={d?.comment ?? ""} className="input" /></label>
                    <button className="btn-secondary mb-0.5">Imputer</button>
                  </form>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Actions */}
      <section className="card space-y-3">
        {status === "open" && isOperator && (
          <form action={closeShift.bind(null, shiftId)}>
            <button className="btn-primary w-full">Clôturer le shift</button>
            <p className="mt-1 text-xs text-slate-500">Après clôture, seul le gérant peut modifier ou valider.</p>
          </form>
        )}
        {status === "closed" && isManager && (
          <>
            <form action={validateShift.bind(null, shiftId)} className="space-y-2">
              <label><span className="label">Note du gérant</span><input name="note" className="input" /></label>
              <button className="btn-primary w-full">Valider le shift</button>
            </form>
            <form action={reopenShift.bind(null, shiftId)}><button className="btn-secondary w-full">Rouvrir pour le chef de piste</button></form>
          </>
        )}
        {status === "closed" && !isManager && <p className="text-sm text-slate-600">Shift clôturé, en attente de validation par le gérant.</p>}
        {status === "validated" && (
          <p className="text-sm text-emerald-800">Validé le {new Date(shift.validated_at!).toLocaleString("fr-SN")}{shift.manager_note && ` · ${shift.manager_note}`}</p>
        )}
      </section>
    </>
  );
}
