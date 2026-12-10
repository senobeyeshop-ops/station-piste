import { parseNumber } from "./format";

export type CalibrationPoint = { height_cm: number; volume_l: number };

/**
 * Lit une table de barrage collée depuis Excel ou saisie à la main :
 * une ligne par point, « hauteur_cm ; volume_l » (séparateur ; ou tabulation),
 * ou « hauteur volume » séparés par un espace.
 */
export function parseCalibration(raw: string): CalibrationPoint[] {
  const rows = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line, i) => {
      let h: string | undefined;
      let v: string | undefined;
      if (/[;\t]/.test(line)) {
        [h, v] = line.split(/[;\t]/).map((p) => p.trim());
      } else {
        const [first, ...rest] = line.split(/\s+/);
        h = first;
        v = rest.join("");
      }
      const height = parseNumber(h ?? null);
      const volume = parseNumber(v ?? null);
      if (height === null || volume === null || height < 0 || volume < 0) {
        throw new Error(`Ligne ${i + 1} illisible : « ${line} »`);
      }
      return { height_cm: height, volume_l: volume };
    });

  rows.sort((a, b) => a.height_cm - b.height_cm);
  for (let i = 1; i < rows.length; i++) {
    if (rows[i].height_cm === rows[i - 1].height_cm) {
      throw new Error(`Hauteur ${rows[i].height_cm} cm en double`);
    }
    if (rows[i].volume_l < rows[i - 1].volume_l) {
      throw new Error(`Le volume baisse à ${rows[i].height_cm} cm : vérifiez la table`);
    }
  }
  return rows;
}

/** Même interpolation linéaire que public.tank_volume_from_height côté base. */
export function volumeFromHeight(points: CalibrationPoint[], heightCm: number): number | null {
  if (points.length === 0) return null;
  const sorted = [...points].sort((a, b) => a.height_cm - b.height_cm);
  const lo = [...sorted].reverse().find((p) => p.height_cm <= heightCm);
  const hi = sorted.find((p) => p.height_cm >= heightCm);
  if (!lo || !hi) return null;
  if (lo.height_cm === hi.height_cm) return lo.volume_l;
  const v = lo.volume_l + ((hi.volume_l - lo.volume_l) * (heightCm - lo.height_cm)) / (hi.height_cm - lo.height_cm);
  return Math.round(v * 100) / 100;
}
