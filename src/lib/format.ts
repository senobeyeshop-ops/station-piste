const fcfa = new Intl.NumberFormat("fr-SN", { maximumFractionDigits: 0 });
const litres = new Intl.NumberFormat("fr-SN", { minimumFractionDigits: 0, maximumFractionDigits: 2 });

/** 125000 -> "125 000 FCFA" */
export function formatFcfa(amount: number): string {
  return `${fcfa.format(Math.round(amount)).replace(/ | /g, " ")} FCFA`;
}

/** 1234.5 -> "1 234,5 L" */
export function formatLitres(volume: number): string {
  return `${litres.format(volume).replace(/ | /g, " ")} L`;
}

/** Lit un nombre saisi au format français ("1 234,50") ou anglais ("1234.50"). */
export function parseNumber(input: FormDataEntryValue | null): number | null {
  if (input === null) return null;
  const s = String(input).replace(/[\s  ]/g, "").replace(",", ".");
  if (s === "") return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export const ROLE_LABELS = {
  owner: "Propriétaire",
  manager: "Gérant de piste",
  supervisor: "Chef de piste",
  attendant: "Pistard",
  accountant: "Comptable",
} as const;

export type MemberRole = keyof typeof ROLE_LABELS;

export const PAYMENT_LABELS = {
  cash: "Espèces",
  wave: "Wave",
  orange_money: "Orange Money",
  card: "Carte bancaire",
} as const;
export type PaymentMethod = keyof typeof PAYMENT_LABELS;

export const SHIFT_STATUS_LABELS = {
  open: "Ouvert",
  closed: "Clôturé",
  validated: "Validé",
} as const;
export type ShiftStatus = keyof typeof SHIFT_STATUS_LABELS;

/** Date du jour à Dakar (UTC+0, sans heure d'été) au format AAAA-MM-JJ. */
export function todayDakar(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}
