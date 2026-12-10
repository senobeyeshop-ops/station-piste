import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSession } from "@/lib/session";
import { formatLitres } from "@/lib/format";
import { ErrorBanner } from "@/components/ErrorBanner";
import { addDelivery, addDip } from "./actions";
import { SubmitButton } from "@/components/SubmitButton";

const fmtDate = (iso: string) => new Date(iso).toLocaleString("fr-SN", { dateStyle: "short", timeStyle: "short", timeZone: "Africa/Dakar" });

function Signed({ value, unit = "L" }: { value: number | null; unit?: string }) {
  if (value === null || value === undefined) return <span>—</span>;
  const v = Number(value);
  const cls = v < 0 ? "text-red-700" : v > 0 ? "text-blue-700" : "text-emerald-700";
  const txt = unit === "L" ? formatLitres(Math.abs(v)) : `${Math.abs(v).toLocaleString("fr-SN")} %`;
  return <span className={`font-semibold ${cls}`}>{v < 0 ? "−" : v > 0 ? "+" : ""}{txt}</span>;
}

export default async function CuvesPage(props: PageProps<"/stations/[id]/cuves">) {
  const { id } = await props.params;
  const { erreur } = await props.searchParams;
  const { supabase, memberships } = await requireSession();

  const { data: station } = await supabase.from("stations").select("id, name, company_id, tank_variance_alert").eq("id", id).maybeSingle();
  if (!station) notFound();

  const [{ data: status }, { data: products }, { data: dips }, { data: variances }, { data: deliveries }] = await Promise.all([
    supabase.from("tank_status").select("*").eq("station_id", id).order("name"),
    supabase.from("products").select("id, name, color").eq("company_id", station.company_id),
    supabase.from("tank_dips").select("id, tank_id, measured_at, height_cm, volume_l, water_cm, note").eq("station_id", id)
      .order("measured_at", { ascending: false }).limit(40),
    supabase.from("tank_dip_variances").select("*").eq("station_id", id).order("measured_at", { ascending: false }).limit(40),
    supabase.from("delivery_details").select("*").eq("station_id", id).order("delivered_at", { ascending: false }).limit(20),
  ]);

  const roles = memberships
    .filter((m) => m.company_id === station.company_id && (m.station_id === null || m.station_id === station.id))
    .map((m) => m.role);
  const canEdit = roles.some((r) => r === "owner" || r === "manager" || r === "supervisor");
  const threshold = Number(station.tank_variance_alert);
  const tanks = status ?? [];
  const tankName = (tid: string) => tanks.find((t) => t.tank_id === tid)?.name ?? "?";
  const product = (pid: string) => products?.find((p) => p.id === pid);

  return (
    <>
      <Link href={`/stations/${id}`} className="text-sm text-blue-700">← {station.name}</Link>
      <h1 className="text-2xl font-bold">Cuves · {station.name}</h1>
      <ErrorBanner message={erreur} />

      {/* État des cuves */}
      <section className="grid gap-3 sm:grid-cols-2">
        {tanks.length === 0 && <p className="text-slate-600">Aucune cuve. Créez-les dans le paramétrage de la station.</p>}
        {tanks.map((t) => {
          const book = t.book_volume_l === null ? null : Number(t.book_volume_l);
          const pct = book === null ? 0 : Math.max(0, Math.min(100, (book / Number(t.capacity_l)) * 100));
          const low = book !== null && book <= Number(t.low_stock_l);
          const p = product(t.product_id);
          return (
            <div key={t.tank_id} className={`card space-y-2 ${low ? "ring-2 ring-red-400" : ""}`}>
              <div className="flex justify-between">
                <p className="font-semibold">{t.name}</p>
                <span className="text-sm" style={{ color: p?.color ?? undefined }}>{p?.name}</span>
              </div>
              {book === null ? (
                <p className="text-sm text-amber-700">Aucun jaugeage : saisissez-en un pour démarrer le suivi.</p>
              ) : (
                <>
                  <div className="h-3 rounded-full bg-slate-200">
                    <div className={`h-3 rounded-full ${low ? "bg-red-500" : "bg-blue-600"}`} style={{ width: `${pct}%` }} />
                  </div>
                  <p className="text-sm">
                    Stock théorique <b>{formatLitres(book)}</b> sur {formatLitres(Number(t.capacity_l))} ({pct.toFixed(0)} %)
                  </p>
                  <p className="text-xs text-slate-500">Dernier jaugeage {formatLitres(Number(t.last_dip_volume_l))} le {fmtDate(t.last_dip_at!)}</p>
                  {low && <p className="text-sm font-semibold text-red-700">Stock bas : commander</p>}
                </>
              )}
            </div>
          );
        })}
      </section>

      {/* Saisie d'un jaugeage */}
      {canEdit && tanks.length > 0 && (
        <section className="card space-y-3">
          <h2 className="font-semibold">Nouveau jaugeage</h2>
          <form action={addDip.bind(null, id)} className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <label><span className="label">Cuve</span>
              <select name="tank_id" className="input">{tanks.map((t) => <option key={t.tank_id} value={t.tank_id}>{t.name}</option>)}</select></label>
            <label><span className="label">Hauteur (cm)</span><input name="height_cm" inputMode="decimal" className="input" /></label>
            <label><span className="label">ou Volume (L)</span><input name="volume_l" inputMode="decimal" className="input" /></label>
            <label><span className="label">Eau (cm)</span><input name="water_cm" inputMode="decimal" className="input" /></label>
            <label><span className="label">Date et heure (vide = maintenant)</span><input type="datetime-local" name="measured_at" className="input" /></label>
            <label><span className="label">Note</span><input name="note" className="input" /></label>
            <div className="col-span-2 sm:col-span-3"><SubmitButton className="btn-primary">Enregistrer le jaugeage</SubmitButton></div>
          </form>
          <p className="text-xs text-slate-500">Avec la hauteur seule, le volume est calculé par la table de barrage de la cuve. Faites le jaugeage au changement de shift, avant l&apos;ouverture du suivant.</p>
        </section>
      )}

      {/* Écarts de cuve */}
      <section className="card space-y-2">
        <h2 className="font-semibold">Écarts de cuve (jaugeage contre stock théorique)</h2>
        {!variances?.length && <p className="text-sm text-slate-600">Il faut au moins deux jaugeages d&apos;une même cuve.</p>}
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-slate-500">
              <th className="py-1">Date</th><th>Cuve</th><th>Ventes</th><th>Livré</th><th>Théorique</th><th>Mesuré</th><th>Écart</th><th>% ventes</th>
            </tr></thead>
            <tbody>
              {variances?.map((v) => {
                const alert = v.variance_pct !== null && Math.abs(Number(v.variance_pct)) > threshold;
                return (
                  <tr key={v.dip_id} className={`border-t ${alert ? "bg-red-50" : ""}`}>
                    <td className="py-1">{fmtDate(v.measured_at)}</td>
                    <td>{tankName(v.tank_id)}</td>
                    <td>{formatLitres(Number(v.sales_l))}</td>
                    <td>{formatLitres(Number(v.deliveries_l))}</td>
                    <td>{formatLitres(Number(v.book_volume_l))}</td>
                    <td>{formatLitres(Number(v.physical_volume_l))}</td>
                    <td><Signed value={v.variance_l} /></td>
                    <td><Signed value={v.variance_pct} unit="%" />{alert && " ⚠"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-slate-500">Lignes en rouge : écart supérieur au seuil de la station ({threshold.toLocaleString("fr-SN")} % des ventes). Négatif = perte.</p>
      </section>

      {/* Livraisons */}
      <section className="card space-y-3">
        <h2 className="font-semibold">Livraisons</h2>
        <ul className="divide-y text-sm">
          {deliveries?.map((d) => (
            <li key={d.id} className="py-2">
              <p><b>{tankName(d.tank_id)}</b> · {fmtDate(d.delivered_at)} {d.delivery_note_number && `· BL ${d.delivery_note_number}`} {d.supplier && `· ${d.supplier}`}</p>
              <p>Facturé {formatLitres(Number(d.invoiced_l))} · mesuré {d.measured_l === null ? "—" : formatLitres(Number(d.measured_l))} · écart <Signed value={d.variance_l} /></p>
            </li>
          ))}
        </ul>
        {canEdit && tanks.length > 0 && (
          <form action={addDelivery.bind(null, id)} className="grid grid-cols-2 gap-2 border-t pt-3 sm:grid-cols-3">
            <label><span className="label">Cuve</span>
              <select name="tank_id" className="input">{tanks.map((t) => <option key={t.tank_id} value={t.tank_id}>{t.name}</option>)}</select></label>
            <label><span className="label">N° bon de livraison</span><input name="delivery_note_number" className="input" /></label>
            <label><span className="label">Fournisseur</span><input name="supplier" className="input" /></label>
            <label><span className="label">Quantité facturée (L)</span><input name="invoiced_l" required inputMode="decimal" className="input" /></label>
            <label><span className="label">Jaugeage avant</span>
              <select name="dip_before_id" className="input"><option value="">—</option>
                {dips?.map((d) => <option key={d.id} value={d.id}>{tankName(d.tank_id)} · {fmtDate(d.measured_at)} · {formatLitres(Number(d.volume_l))}</option>)}
              </select></label>
            <label><span className="label">Jaugeage après</span>
              <select name="dip_after_id" className="input"><option value="">—</option>
                {dips?.map((d) => <option key={d.id} value={d.id}>{tankName(d.tank_id)} · {fmtDate(d.measured_at)} · {formatLitres(Number(d.volume_l))}</option>)}
              </select></label>
            <label><span className="label">ou Quantité mesurée (L)</span><input name="measured_l_manual" inputMode="decimal" className="input" /></label>
            <label><span className="label">Date et heure (vide = maintenant)</span><input type="datetime-local" name="delivered_at" className="input" /></label>
            <label><span className="label">Note</span><input name="note" className="input" /></label>
            <div className="col-span-2 sm:col-span-3"><SubmitButton className="btn-primary">Enregistrer la livraison</SubmitButton></div>
          </form>
        )}
        <p className="text-xs text-slate-500">Quantité mesurée = jaugeage après − jaugeage avant, pompes de la cuve arrêtées pendant le dépotage.</p>
      </section>
    </>
  );
}
