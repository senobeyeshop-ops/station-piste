export type DailySalesRow = { station_id: string; business_date: string; product_id: string; liters: number | string; amount: number | string };

/** Décale une date AAAA-MM-JJ de n jours. */
export function shiftDate(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Série continue de `days` jours se terminant à `end`, les jours sans vente valent 0. */
export function dailySeries(rows: DailySalesRow[], end: string, days: number) {
  const totals = new Map<string, { amount: number; liters: number }>();
  for (const r of rows) {
    const t = totals.get(r.business_date) ?? { amount: 0, liters: 0 };
    t.amount += Number(r.amount);
    t.liters += Number(r.liters);
    totals.set(r.business_date, t);
  }
  return Array.from({ length: days }, (_, i) => {
    const date = shiftDate(end, i - days + 1);
    return { date, ...(totals.get(date) ?? { amount: 0, liters: 0 }) };
  });
}

/** Totaux par produit pour un jour donné, triés par montant décroissant. */
export function salesByProduct(rows: DailySalesRow[], date: string) {
  const map = new Map<string, { product_id: string; liters: number; amount: number }>();
  for (const r of rows.filter((x) => x.business_date === date)) {
    const t = map.get(r.product_id) ?? { product_id: r.product_id, liters: 0, amount: 0 };
    t.liters += Number(r.liters);
    t.amount += Number(r.amount);
    map.set(r.product_id, t);
  }
  return [...map.values()].sort((a, b) => b.amount - a.amount);
}

export type VarianceRow = { attendant_id: string; full_name: string; station_id: string; variance: number | string; charged_amount: number | string };

/** Cumul des écarts par pistard : manquants, excédents, imputé ; les plus gros manquants d'abord. */
export function varianceByAttendant(rows: VarianceRow[]) {
  const map = new Map<string, { attendant_id: string; full_name: string; station_id: string; shortage: number; surplus: number; charged: number; shifts: number }>();
  for (const r of rows) {
    const t = map.get(r.attendant_id) ?? { attendant_id: r.attendant_id, full_name: r.full_name, station_id: r.station_id, shortage: 0, surplus: 0, charged: 0, shifts: 0 };
    const v = Number(r.variance);
    if (v < 0) t.shortage += -v;
    else t.surplus += v;
    t.charged += Number(r.charged_amount);
    t.shifts += 1;
    map.set(r.attendant_id, t);
  }
  return [...map.values()].sort((a, b) => b.shortage - a.shortage);
}

/** Graduation « ronde » de l'axe (1, 2, 5 × 10^n) au-dessus du maximum. */
export function niceMax(max: number): number {
  if (max <= 0) return 1;
  const pow = 10 ** Math.floor(Math.log10(max));
  for (const m of [1, 2, 5, 10]) if (m * pow >= max) return m * pow;
  return 10 * pow;
}

/** 1 250 000 -> "1,25 M" ; 460 000 -> "460 k" (axes et tuiles) */
export function compactFcfa(n: number): string {
  if (Math.abs(n) >= 1_000_000) return `${(n / 1_000_000).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} M`;
  if (Math.abs(n) >= 1_000) return `${Math.round(n / 1_000).toLocaleString("fr-FR")} k`;
  return String(Math.round(n));
}
