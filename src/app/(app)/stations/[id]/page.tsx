import Link from "next/link";
import { ErrorBanner } from "@/components/ErrorBanner";
import { notFound } from "next/navigation";
import { requireSession } from "@/lib/session";
import { formatFcfa, formatLitres } from "@/lib/format";
import { SubmitButton } from "@/components/SubmitButton";
import {
  addNozzle, addPrice, addPump, addTank, saveCalibration, saveShiftSlot, updateStation,
} from "./actions";

type Product = { id: string; name: string; color: string | null };

export default async function StationPage(props: PageProps<"/stations/[id]">) {
  const { id } = await props.params;
  const { erreur } = await props.searchParams;
  const { supabase, now } = await requireSession();

  const { data: station } = await supabase
    .from("stations").select("*").eq("id", id).maybeSingle();
  if (!station) notFound();

  const [{ data: canManage }, products, slots, prices, tanks, pumps, nozzles] = await Promise.all([
    supabase.rpc("can_manage_station_rpc", { p_station_id: id }),
    supabase.from("products").select("id, name, color").eq("company_id", station.company_id).eq("is_active", true).order("name"),
    supabase.from("shift_slots").select("*").eq("station_id", id).order("position"),
    supabase.from("prices").select("product_id, price_per_liter, effective_from").eq("station_id", id)
      .order("effective_from", { ascending: false }),
    supabase.from("tanks").select("id, name, product_id, capacity_l, low_stock_l").eq("station_id", id).order("name"),
    supabase.from("pumps").select("id, name").eq("station_id", id).order("name"),
    supabase.from("nozzles").select("id, name, pump_id, tank_id, initial_index").eq("station_id", id).order("name"),
  ]);
  const tankIds = (tanks.data ?? []).map((t) => t.id);
  const calibrations = tankIds.length
    ? await supabase.from("tank_calibrations").select("tank_id, height_cm, volume_l").in("tank_id", tankIds).order("height_cm")
    : { data: [] as { tank_id: string; height_cm: number; volume_l: number }[] };

  const productList = (products.data ?? []) as Product[];
  const productName = (pid: string) => productList.find((p) => p.id === pid)?.name ?? "?";
  const currentPrice = (pid: string) =>
    prices.data?.find((p) => p.product_id === pid && new Date(p.effective_from).getTime() <= now);
  const upcomingPrices = prices.data?.filter((p) => new Date(p.effective_from).getTime() > now) ?? [];
  const tankList = tanks.data ?? [];
  const calibFor = (tid: string) => (calibrations.data ?? []).filter((c) => c.tank_id === tid);
  const manage = Boolean(canManage);

  const bind = <T,>(fn: (sid: string, f: FormData) => Promise<T>) => fn.bind(null, id);

  return (
    <>
      <Link href="/stations" className="text-sm text-blue-700">← Stations</Link>
      <ErrorBanner message={erreur} />
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">{station.name}</h1>
        <div className="flex gap-2">
          <Link href={`/stations/${id}/shifts`} className="btn-primary">Shifts et caisse</Link>
          <Link href={`/stations/${id}/cuves`} className="btn-secondary">Cuves</Link>
        </div>
      </div>

      {/* Informations */}
      <section className="card space-y-3">
        <h2 className="font-semibold">Informations</h2>
        <form action={bind(updateStation)} className="grid gap-3 sm:grid-cols-2">
          <label><span className="label">Nom</span><input name="name" defaultValue={station.name} required className="input" disabled={!manage} /></label>
          <label><span className="label">Réseau ou marque</span><input name="brand" defaultValue={station.brand ?? ""} className="input" disabled={!manage} /></label>
          <label><span className="label">Ville</span><input name="city" defaultValue={station.city ?? ""} className="input" disabled={!manage} /></label>
          <label><span className="label">Adresse</span><input name="address" defaultValue={station.address ?? ""} className="input" disabled={!manage} /></label>
          <label><span className="label">Seuil d&apos;alerte écart cuve (%)</span>
            <input name="tank_variance_alert" defaultValue={String(station.tank_variance_alert)} inputMode="decimal" className="input" disabled={!manage} /></label>
          {manage && <div className="flex items-end"><SubmitButton className="btn-primary">Enregistrer</SubmitButton></div>}
        </form>
      </section>

      {/* Shifts */}
      <section className="card space-y-3">
        <h2 className="font-semibold">Shifts</h2>
        <ul className="space-y-2">
          {slots.data?.map((s) => (
            <li key={s.id}>
              <form action={bind(saveShiftSlot)} className="flex flex-wrap items-end gap-2">
                <input type="hidden" name="id" value={s.id} />
                <input type="hidden" name="position" value={s.position} />
                <label className="w-32"><span className="label">Nom</span><input name="name" defaultValue={s.name} className="input" disabled={!manage} /></label>
                <label><span className="label">Début</span><input type="time" name="start_time" defaultValue={s.start_time.slice(0, 5)} className="input" disabled={!manage} /></label>
                <label><span className="label">Fin</span><input type="time" name="end_time" defaultValue={s.end_time.slice(0, 5)} className="input" disabled={!manage} /></label>
                <label className="flex items-center gap-1 pb-3 text-sm"><input type="checkbox" name="is_active" defaultChecked={s.is_active} disabled={!manage} /> actif</label>
                {manage && <SubmitButton className="btn-secondary mb-0.5">OK</SubmitButton>}
              </form>
            </li>
          ))}
        </ul>
        {manage && (
          <form action={bind(saveShiftSlot)} className="flex flex-wrap items-end gap-2 border-t pt-3">
            <input type="hidden" name="position" value={(slots.data?.length ?? 0) + 1} />
            <label className="w-32"><span className="label">Nouveau shift</span><input name="name" required className="input" placeholder="Soir" /></label>
            <label><span className="label">Début</span><input type="time" name="start_time" required className="input" /></label>
            <label><span className="label">Fin</span><input type="time" name="end_time" required className="input" /></label>
            <SubmitButton className="btn-secondary mb-0.5">+ Ajouter</SubmitButton>
          </form>
        )}
        <p className="text-xs text-slate-500">Pour passer en 3 × 8 h, modifiez les horaires des deux shifts et ajoutez-en un troisième.</p>
      </section>

      {/* Prix */}
      <section className="card space-y-3">
        <h2 className="font-semibold">Prix au litre</h2>
        <table className="w-full text-sm">
          <thead><tr className="text-left text-slate-500"><th>Produit</th><th>Prix actuel</th><th>Depuis</th></tr></thead>
          <tbody>
            {productList.map((p) => {
              const cp = currentPrice(p.id);
              return (
                <tr key={p.id} className="border-t">
                  <td className="py-2">{p.name}</td>
                  <td>{cp ? formatFcfa(cp.price_per_liter) : <span className="text-amber-700">non défini</span>}</td>
                  <td>{cp ? new Date(cp.effective_from).toLocaleString("fr-SN") : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {upcomingPrices.length > 0 && (
          <p className="text-sm text-slate-600">
            À venir : {upcomingPrices.map((p) => `${productName(p.product_id)} ${formatFcfa(p.price_per_liter)} le ${new Date(p.effective_from).toLocaleString("fr-SN")}`).join(" ; ")}
          </p>
        )}
        {manage && (
          <form action={bind(addPrice)} className="flex flex-wrap items-end gap-2 border-t pt-3">
            <label><span className="label">Produit</span>
              <select name="product_id" required className="input">{productList.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
            <label className="w-32"><span className="label">Prix (FCFA/L)</span><input name="price_per_liter" required inputMode="numeric" className="input" /></label>
            <label><span className="label">À partir de (vide = maintenant)</span><input type="datetime-local" name="effective_from" className="input" /></label>
            <SubmitButton className="btn-secondary mb-0.5">Nouveau prix</SubmitButton>
          </form>
        )}
        <p className="text-xs text-slate-500">Les prix ne sont jamais modifiés : chaque changement crée une nouvelle ligne datée, ce qui garde l&apos;historique pour les calculs.</p>
      </section>

      {/* Cuves */}
      <section className="card space-y-3">
        <h2 className="font-semibold">Cuves</h2>
        {tankList.length === 0 && <p className="text-sm text-slate-600">Aucune cuve.</p>}
        <ul className="space-y-3">
          {tankList.map((t) => {
            const cal = calibFor(t.id);
            return (
              <li key={t.id} className="rounded-lg border p-3">
                <p className="font-medium">{t.name} · {productName(t.product_id)}</p>
                <p className="text-sm text-slate-500">Capacité {formatLitres(Number(t.capacity_l))} · alerte sous {formatLitres(Number(t.low_stock_l))} · barrage : {cal.length} point(s)</p>
                {manage && (
                  <details className="mt-2">
                    <summary className="cursor-pointer text-sm text-blue-700">Table de barrage (cm → litres)</summary>
                    <form action={bind(saveCalibration)} className="mt-2 space-y-2">
                      <input type="hidden" name="tank_id" value={t.id} />
                      <textarea name="calibration" rows={8} className="input font-mono text-sm"
                        defaultValue={cal.map((c) => `${c.height_cm};${c.volume_l}`).join("\n")}
                        placeholder={"0;0\n10;350\n20;1020\n…"} />
                      <p className="text-xs text-slate-500">Une ligne par point : hauteur en cm ; volume en litres. Vous pouvez coller deux colonnes depuis Excel.</p>
                      <SubmitButton className="btn-secondary">Enregistrer la table</SubmitButton>
                    </form>
                  </details>
                )}
              </li>
            );
          })}
        </ul>
        {manage && (
          <form action={bind(addTank)} className="flex flex-wrap items-end gap-2 border-t pt-3">
            <label className="w-36"><span className="label">Nom</span><input name="name" required className="input" placeholder="Cuve Super 1" /></label>
            <label><span className="label">Produit</span>
              <select name="product_id" required className="input">{productList.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
            <label className="w-32"><span className="label">Capacité (L)</span><input name="capacity_l" required inputMode="decimal" className="input" /></label>
            <label className="w-32"><span className="label">Alerte sous (L)</span><input name="low_stock_l" inputMode="decimal" className="input" /></label>
            <SubmitButton className="btn-secondary mb-0.5">+ Cuve</SubmitButton>
          </form>
        )}
      </section>

      {/* Pompes et pistolets */}
      <section className="card space-y-3">
        <h2 className="font-semibold">Pompes et pistolets</h2>
        {(pumps.data ?? []).map((p) => (
          <div key={p.id} className="rounded-lg border p-3 space-y-2">
            <p className="font-medium">{p.name}</p>
            <ul className="text-sm">
              {(nozzles.data ?? []).filter((n) => n.pump_id === p.id).map((n) => {
                const tank = tankList.find((t) => t.id === n.tank_id);
                return (
                  <li key={n.id}>
                    {n.name} → {tank?.name ?? "?"} ({tank ? productName(tank.product_id) : "?"}) · index initial {Number(n.initial_index).toLocaleString("fr-SN")}
                  </li>
                );
              })}
            </ul>
            {manage && tankList.length > 0 && (
              <form action={bind(addNozzle)} className="flex flex-wrap items-end gap-2">
                <input type="hidden" name="pump_id" value={p.id} />
                <label className="w-32"><span className="label">Pistolet</span><input name="name" required className="input" placeholder="P1-Super" /></label>
                <label><span className="label">Cuve</span>
                  <select name="tank_id" required className="input">{tankList.map((t) => <option key={t.id} value={t.id}>{t.name} ({productName(t.product_id)})</option>)}</select></label>
                <label className="w-40"><span className="label">Index actuel</span><input name="initial_index" required inputMode="decimal" className="input" /></label>
                <SubmitButton className="btn-secondary mb-0.5">+ Pistolet</SubmitButton>
              </form>
            )}
          </div>
        ))}
        {manage && tankList.length === 0 && <p className="text-sm text-amber-700">Créez d&apos;abord une cuve pour pouvoir y relier des pistolets.</p>}
        {manage && (
          <form action={bind(addPump)} className="flex items-end gap-2 border-t pt-3">
            <label className="w-40"><span className="label">Nouvelle pompe</span><input name="name" required className="input" placeholder="Pompe 1" /></label>
            <SubmitButton className="btn-secondary mb-0.5">+ Pompe</SubmitButton>
          </form>
        )}
      </section>
    </>
  );
}
