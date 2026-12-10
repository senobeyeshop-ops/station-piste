import Link from "next/link";
import { requireSession } from "@/lib/session";
import { formatFcfa, formatLitres, todayDakar } from "@/lib/format";
import { compactFcfa, dailySeries, salesByProduct, shiftDate, varianceByAttendant, type DailySalesRow, type VarianceRow } from "@/lib/dashboard";
import { SalesChart } from "@/components/SalesChart";

const DAYS = 14;

type TankRow = { tank_id: string; station_id: string; name: string; capacity_l: number; low_stock_l: number; book_volume_l: number | null };
type DipVarRow = { dip_id: string; station_id: string; tank_id: string; variance_l: number; variance_pct: number | null };
type ShiftRow = { id: string; station_id: string; business_date: string; opened_at: string; shift_slots: unknown };

function Tile({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "bad" | "good" }) {
  return (
    <div className="card">
      <p className="text-xs text-slate-500">{label}</p>
      <p className={`text-xl font-bold tabular-nums ${tone === "bad" ? "text-red-700" : tone === "good" ? "text-emerald-700" : ""}`}>{value}</p>
      {sub && <p className="text-xs text-slate-500">{sub}</p>}
    </div>
  );
}

export default async function DashboardPage(props: PageProps<"/">) {
  const sp = await props.searchParams;
  const { supabase, now, isOwner, company } = await requireSession();
  const today = todayDakar(now);
  const stationId = typeof sp.station === "string" && sp.station ? sp.station : null;
  // Journée en cours = celle du shift ouvert (le shift de nuit appartient à la veille), sinon aujourd'hui.
  const { data: current } = await (stationId ? supabase.from("shifts").select("business_date").eq("station_id", stationId) : supabase.from("shifts").select("business_date"))
    .eq("company_id", company.id).eq("status", "open").order("business_date", { ascending: false }).limit(1);
  const businessDay = current?.[0]?.business_date ?? today;
  const date = typeof sp.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : businessDay;
  const from = shiftDate(date, -(DAYS - 1));
  const from30 = shiftDate(date, -29);
  const since7 = new Date(now - 7 * 864e5).toISOString();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const scope = (q: any) => (stationId ? q.eq("station_id", stationId) : q).eq("company_id", company.id);

  const [stations, products, sales, variances, tanks, dipVariances, pending, openShifts] = await Promise.all([
    supabase.from("stations").select("id, name, tank_variance_alert").eq("company_id", company.id).eq("is_active", true).order("name"),
    supabase.from("products").select("id, name, color").eq("company_id", company.id),
    scope(supabase.from("daily_sales").select("station_id, business_date, product_id, liters, amount").gte("business_date", from).lte("business_date", date)),
    scope(supabase.from("attendant_variances").select("attendant_id, full_name, station_id, variance, charged_amount, business_date").neq("shift_status", "open").gte("business_date", from30).lte("business_date", date)),
    scope(supabase.from("tank_status").select("*")),
    scope(supabase.from("tank_dip_variances").select("dip_id, station_id, tank_id, measured_at, variance_l, variance_pct").gte("measured_at", since7)),
    scope(supabase.from("shifts").select("id, station_id, business_date, shift_slots(name)").eq("status", "closed")),
    scope(supabase.from("shifts").select("id, station_id, opened_at, shift_slots(name)").eq("status", "open")),
  ]);

  const stationList = stations.data ?? [];
  if (stationList.length === 0) {
    return (
      <div className="card space-y-2">
        <h1 className="text-xl font-bold">Bienvenue</h1>
        <p className="text-slate-600">Commencez par créer votre première station.</p>
        {isOwner && <Link href="/stations/nouvelle" className="btn-primary">+ Nouvelle station</Link>}
      </div>
    );
  }

  const tankRows = (tanks.data ?? []) as TankRow[];
  const dipVarRows = (dipVariances.data ?? []) as DipVarRow[];
  const pendingRows = (pending.data ?? []) as ShiftRow[];
  const openRows = (openShifts.data ?? []) as ShiftRow[];
  const stationName = (id: string) => stationList.find((s) => s.id === id)?.name ?? "?";
  const productOf = (id: string) => products.data?.find((p) => p.id === id);
  const salesRows = (sales.data ?? []) as DailySalesRow[];
  const series = dailySeries(salesRows, date, DAYS);
  const day = series[series.length - 1];
  const prev = series[series.length - 2];
  const byProduct = salesByProduct(salesRows, date);
  const varRows = (variances.data ?? []) as (VarianceRow & { business_date: string })[];
  const dayVariance = varRows.filter((v) => v.business_date === date).reduce((s, v) => s + Number(v.variance), 0);
  const byAttendant = varianceByAttendant(varRows).filter((a) => a.shortage > 0 || a.surplus > 0);

  // Alertes
  type Alert = { level: "critical" | "warning"; text: string; href: string };
  const alerts: Alert[] = [];
  for (const t of tankRows) {
    if (t.book_volume_l !== null && Number(t.book_volume_l) <= Number(t.low_stock_l)) {
      alerts.push({ level: "critical", text: `Stock bas : ${t.name} (${stationName(t.station_id)}), ${formatLitres(Number(t.book_volume_l))}`, href: `/stations/${t.station_id}/cuves` });
    }
  }
  for (const v of dipVarRows) {
    const threshold = Number(stationList.find((s) => s.id === v.station_id)?.tank_variance_alert ?? 0.5);
    if (v.variance_pct !== null && Math.abs(Number(v.variance_pct)) > threshold) {
      const t = tankRows.find((x) => x.tank_id === v.tank_id);
      alerts.push({ level: "warning", text: `Écart de cuve ${Number(v.variance_pct).toLocaleString("fr-SN")} % (${formatLitres(Number(v.variance_l))}) : ${t?.name ?? "cuve"}, ${stationName(v.station_id)}`, href: `/stations/${v.station_id}/cuves` });
    }
  }
  for (const s of pendingRows) {
    alerts.push({ level: "warning", text: `Shift à valider : ${(s.shift_slots as unknown as { name: string })?.name} du ${s.business_date}, ${stationName(s.station_id)}`, href: `/shifts/${s.id}` });
  }
  for (const s of openRows) {
    const hours = (now - new Date(s.opened_at).getTime()) / 36e5;
    if (hours > 14) {
      alerts.push({ level: "warning", text: `Shift ouvert depuis ${Math.floor(hours)} h : ${(s.shift_slots as unknown as { name: string })?.name}, ${stationName(s.station_id)}`, href: `/shifts/${s.id}` });
    }
  }
  alerts.sort((a, b) => (a.level === b.level ? 0 : a.level === "critical" ? -1 : 1));

  const trend = prev.amount > 0 ? Math.round(((day.amount - prev.amount) / prev.amount) * 100) : null;

  return (
    <>
      {/* Filtres */}
      <form className="flex flex-wrap items-end gap-2">
        <label><span className="label">Station</span>
          <select name="station" defaultValue={stationId ?? ""} className="input">
            <option value="">Toutes les stations</option>
            {stationList.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select></label>
        <label><span className="label">Jour</span><input type="date" name="date" defaultValue={date} max={today} className="input" /></label>
        <button className="btn-secondary mb-0.5">Afficher</button>
        <Link href="/stations" className="ml-auto text-sm text-blue-700 mb-3">Gérer les stations →</Link>
      </form>

      <h1 className="text-xl font-bold">
        Tableau de bord · {stationId ? stationName(stationId) : "toutes les stations"} · {date === today ? "aujourd'hui" : date === businessDay ? `journée du ${date} (en cours)` : date}
      </h1>

      {/* Chiffres du jour */}
      <section className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Tile label="Ventes carburant" value={formatFcfa(day.amount)}
          sub={trend === null ? undefined : `${trend >= 0 ? "+" : "−"}${Math.abs(trend)} % par rapport à la veille`} />
        <Tile label="Litres vendus" value={formatLitres(day.liters)} />
        <Tile label="Écart de caisse du jour" value={dayVariance === 0 ? "0 FCFA" : `${dayVariance < 0 ? "−" : "+"}${formatFcfa(Math.abs(dayVariance))}`}
          tone={dayVariance < 0 ? "bad" : dayVariance > 0 ? undefined : "good"} sub="négatif = manquant" />
        <Tile label="Shifts à valider" value={String(pendingRows.length)} tone={(pendingRows.length) > 0 ? "bad" : "good"} />
      </section>
      <p className="text-xs text-slate-500">Les ventes comptent les pistolets dont l&apos;index de fin est saisi.</p>

      {/* Alertes */}
      <section className="card space-y-2">
        <h2 className="font-semibold">Alertes</h2>
        {alerts.length === 0 ? (
          <p className="text-sm text-emerald-700">✓ Aucune alerte</p>
        ) : (
          <ul className="space-y-1 text-sm">
            {alerts.map((a, i) => (
              <li key={i}>
                <Link href={a.href} className={`flex gap-2 rounded-lg p-2 ${a.level === "critical" ? "bg-red-50 text-red-900" : "bg-amber-50 text-amber-900"}`}>
                  <span aria-hidden>{a.level === "critical" ? "⛔" : "⚠"}</span>
                  <span><b>{a.level === "critical" ? "Critique" : "À traiter"}</b> · {a.text}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Tendance */}
      <section className="card space-y-2">
        <h2 className="font-semibold">Ventes carburant par jour (FCFA), {DAYS} derniers jours</h2>
        <SalesChart data={series} highlight={date} />
      </section>

      <div className="grid gap-4 sm:grid-cols-2">
        {/* Par produit */}
        <section className="card space-y-2">
          <h2 className="font-semibold">Ventes du jour par produit</h2>
          {byProduct.length === 0 ? <p className="text-sm text-slate-600">Aucune vente enregistrée ce jour.</p> : (
            <table className="w-full text-sm">
              <thead><tr className="text-left text-slate-500"><th>Produit</th><th className="text-right">Litres</th><th className="text-right">Montant</th></tr></thead>
              <tbody>
                {byProduct.map((p) => {
                  const prod = productOf(p.product_id);
                  return (
                    <tr key={p.product_id} className="border-t">
                      <td className="py-1"><span className="mr-2 inline-block h-2.5 w-2.5 rounded-full" style={{ background: prod?.color ?? "#94a3b8" }} />{prod?.name ?? "?"}</td>
                      <td className="text-right tabular-nums">{formatLitres(p.liters)}</td>
                      <td className="text-right tabular-nums">{formatFcfa(p.amount)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </section>

        {/* Cuves */}
        <section className="card space-y-2">
          <h2 className="font-semibold">Niveau des cuves (stock théorique)</h2>
          {tankRows.length === 0 && <p className="text-sm text-slate-600">Aucune cuve.</p>}
          <ul className="space-y-2 text-sm">
            {tankRows.map((t) => {
              const book = t.book_volume_l === null ? null : Number(t.book_volume_l);
              const pct = book === null ? 0 : Math.max(0, Math.min(100, (book / Number(t.capacity_l)) * 100));
              const low = book !== null && book <= Number(t.low_stock_l);
              return (
                <li key={t.tank_id}>
                  <Link href={`/stations/${t.station_id}/cuves`} className="block">
                    <div className="flex justify-between">
                      <span>{t.name}{!stationId && <span className="text-slate-500"> · {stationName(t.station_id)}</span>}</span>
                      <span className="tabular-nums">{book === null ? "jaugeage manquant" : `${formatLitres(book)} · ${pct.toFixed(0)} %`}</span>
                    </div>
                    <div className="mt-1 h-2 rounded-full bg-slate-200">
                      <div className={`h-2 rounded-full ${low ? "bg-red-500" : "bg-blue-600"}`} style={{ width: `${pct}%` }} />
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      {/* Écarts par pistard */}
      <section className="card space-y-2">
        <h2 className="font-semibold">Écarts de caisse par pistard, 30 derniers jours</h2>
        {byAttendant.length === 0 ? <p className="text-sm text-emerald-700">✓ Aucun écart sur la période.</p> : (
          <table className="w-full text-sm">
            <thead><tr className="text-left text-slate-500">
              <th>Pistard</th><th className="text-right">Shifts</th><th className="text-right">Manquants</th><th className="text-right">Excédents</th><th className="text-right">Imputé</th>
            </tr></thead>
            <tbody>
              {byAttendant.map((a) => (
                <tr key={a.attendant_id} className="border-t">
                  <td className="py-1">{a.full_name}{!stationId && stationList.length > 1 && <span className="text-slate-500"> · {stationName(a.station_id)}</span>}</td>
                  <td className="text-right tabular-nums">{a.shifts}</td>
                  <td className="text-right tabular-nums text-red-700">{a.shortage ? formatFcfa(a.shortage) : "—"}</td>
                  <td className="text-right tabular-nums">{a.surplus ? formatFcfa(a.surplus) : "—"}</td>
                  <td className="text-right tabular-nums">{a.charged ? formatFcfa(a.charged) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="text-xs text-slate-500">Total des manquants : {compactFcfa(byAttendant.reduce((s, a) => s + a.shortage, 0))} FCFA.</p>
      </section>
    </>
  );
}
