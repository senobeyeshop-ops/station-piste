import { describe, expect, it } from "vitest";
import { formatFcfa, formatLitres, parseNumber } from "./format";

describe("formatFcfa", () => {
  it("sépare les milliers et arrondit", () => {
    expect(formatFcfa(125000)).toBe("125 000 FCFA");
    expect(formatFcfa(919.6)).toBe("920 FCFA");
  });
});

describe("formatLitres", () => {
  it("garde deux décimales au plus", () => {
    expect(formatLitres(1234.5)).toBe("1 234,5 L");
  });
});

describe("parseNumber", () => {
  it("accepte la virgule et les espaces", () => {
    expect(parseNumber("1 234,50")).toBe(1234.5);
    expect(parseNumber("990")).toBe(990);
  });
  it("renvoie null pour une saisie vide ou invalide", () => {
    expect(parseNumber("")).toBeNull();
    expect(parseNumber("abc")).toBeNull();
    expect(parseNumber(null)).toBeNull();
  });
});
