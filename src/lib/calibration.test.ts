import { describe, expect, it } from "vitest";
import { parseCalibration, volumeFromHeight } from "./calibration";

describe("parseCalibration", () => {
  it("lit les formats Excel, point-virgule et espace", () => {
    expect(parseCalibration("0;0\n100\t10 000\n200 25000,5")).toEqual([
      { height_cm: 0, volume_l: 0 },
      { height_cm: 100, volume_l: 10000 },
      { height_cm: 200, volume_l: 25000.5 },
    ]);
  });
  it("trie par hauteur et ignore les lignes vides", () => {
    expect(parseCalibration("\n200;20\n\n100;10\n").map((p) => p.height_cm)).toEqual([100, 200]);
  });
  it("refuse les doublons, les volumes décroissants et les lignes illisibles", () => {
    expect(() => parseCalibration("100;10\n100;12")).toThrow(/double/);
    expect(() => parseCalibration("100;50\n200;10")).toThrow(/baisse/);
    expect(() => parseCalibration("abc")).toThrow(/Ligne 1/);
  });
});

describe("volumeFromHeight", () => {
  const pts = [
    { height_cm: 0, volume_l: 0 },
    { height_cm: 100, volume_l: 10000 },
    { height_cm: 200, volume_l: 25000 },
  ];
  it("interpole entre deux points (même résultat que la base)", () => {
    expect(volumeFromHeight(pts, 150)).toBe(17500);
    expect(volumeFromHeight(pts, 100)).toBe(10000);
  });
  it("renvoie null hors table", () => {
    expect(volumeFromHeight(pts, 250)).toBeNull();
    expect(volumeFromHeight([], 10)).toBeNull();
  });
});
