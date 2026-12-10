/**
 * File d'attente des saisies faites sans réseau, gardée dans le navigateur
 * (localStorage) jusqu'à la synchronisation.
 */
export type Fields = Record<string, string>;
export type PendingOp = {
  key: string;
  kind: "reading" | "payment";
  shiftId: string;
  readingId?: string;
  fields: Fields;
  label: string;
  userId: string;
  createdAt: number;
  error?: string | null;
};

export const QUEUE_KEY = "station-piste:file-hors-ligne";
export const QUEUE_EVENT = "station-piste:file";

type Store = Pick<Storage, "getItem" | "setItem">;
const store = (): Store | null => (typeof localStorage === "undefined" ? null : localStorage);

export function readQueue(s: Store | null = store()): PendingOp[] {
  try {
    const raw = s?.getItem(QUEUE_KEY);
    return raw ? (JSON.parse(raw) as PendingOp[]) : [];
  } catch {
    return [];
  }
}

function write(ops: PendingOp[], s: Store | null) {
  s?.setItem(QUEUE_KEY, JSON.stringify(ops));
  if (typeof window !== "undefined") window.dispatchEvent(new Event(QUEUE_EVENT));
}

/**
 * Ajoute une saisie. Une nouvelle relève du même pistolet remplace l'ancienne
 * (seule la dernière valeur compte) ; les versements s'additionnent.
 */
export function enqueue(op: PendingOp, s: Store | null = store()) {
  const ops = readQueue(s).filter((o) => !(op.kind === "reading" && o.kind === "reading" && o.readingId === op.readingId));
  write([...ops, op], s);
}

/** Retire les saisies synchronisées et note l'erreur des autres. */
export function applyResults(results: Record<string, string | null>, s: Store | null = store()) {
  const ops = readQueue(s)
    .filter((o) => !(o.key in results && results[o.key] === null))
    .map((o) => (o.key in results ? { ...o, error: results[o.key] } : o));
  write(ops, s);
}

export function removeOp(key: string, s: Store | null = store()) {
  write(readQueue(s).filter((o) => o.key !== key), s);
}

/** Erreur réseau (fetch impossible) plutôt qu'erreur métier renvoyée par le serveur. */
export function isNetworkError(e: unknown) {
  return e instanceof TypeError || (e instanceof Error && /fetch|network|réseau/i.test(e.message));
}
