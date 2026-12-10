import { describe, expect, it } from "vitest";
import { humanizeDbError } from "./errors";

describe("humanizeDbError", () => {
  it("traduit les contraintes connues", () => {
    expect(humanizeDbError('violates check constraint "index_fin_coherent"')).toMatch(/index de fin/);
    expect(humanizeDbError("new row violates row-level security policy")).toMatch(/droits/);
  });
  it("laisse passer les messages métier", () => {
    expect(humanizeDbError("Prix manquant pour : Gasoil")).toBe("Prix manquant pour : Gasoil");
  });
});
