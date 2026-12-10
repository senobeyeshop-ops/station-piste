import { describe, expect, it } from "vitest";
import { compactFcfa, dailySeries, niceMax, salesByProduct, shiftDate, varianceByAttendant } from "./dashboard";

const rows = [
  { station_id: "s1", business_date: "2026-12-10", product_id: "sup", liters: "500", amount: "460000" },
  { station_id: "s2", business_date: "2026-12-10", product_id: "sup", liters: 100, amount: 92000 },
  { station_id: "s1", business_date: "2026-12-10", product_id: "go", liters: 195, amount: 147225 },
  { station_id: "s1", business_date: "2026-12-08", product_id: "go", liters: 10, amount: 7550 },
];

describe("dates", () => {
  it("traverse les fins de mois", () => {
    expect(shiftDate("2026-12-01", -1)).toBe("2026-11-30");
    expect(shiftDate("2026-12-31", 1)).toBe("2027-01-01");
  });
});

describe("dailySeries", () => {
  it("remplit les jours sans vente et additionne les stations", () => {
    const s = dailySeries(rows, "2026-12-10", 3);
    expect(s.map((d) => d.date)).toEqual(["2026-12-08", "2026-12-09", "2026-12-10"]);
    expect(s.map((d) => d.amount)).toEqual([7550, 0, 699225]);
  });
});

describe("salesByProduct", () => {
  it("agrège par produit pour le jour choisi", () => {
    expect(salesByProduct(rows, "2026-12-10")).toEqual([
      { product_id: "sup", liters: 600, amount: 552000 },
      { product_id: "go", liters: 195, amount: 147225 },
    ]);
  });
});

describe("varianceByAttendant", () => {
  it("sépare manquants et excédents et trie par manquant", () => {
    const r = varianceByAttendant([
      { attendant_id: "a", full_name: "Awa", station_id: "s1", variance: 500, charged_amount: 0 },
      { attendant_id: "m", full_name: "Moussa", station_id: "s1", variance: "-3000", charged_amount: "3000" },
      { attendant_id: "m", full_name: "Moussa", station_id: "s1", variance: -1000, charged_amount: 0 },
    ]);
    expect(r[0]).toEqual({ attendant_id: "m", full_name: "Moussa", station_id: "s1", shortage: 4000, surplus: 0, charged: 3000, shifts: 2 });
    expect(r[1].surplus).toBe(500);
  });
});

describe("axes", () => {
  it("arrondit le maximum", () => {
    expect(niceMax(699225)).toBe(1_000_000);
    expect(niceMax(460000)).toBe(500_000);
    expect(niceMax(0)).toBe(1);
  });
  it("abrège les montants", () => {
    expect(compactFcfa(1_250_000)).toBe("1,25 M");
    expect(compactFcfa(460_000)).toBe("460 k");
  });
});
