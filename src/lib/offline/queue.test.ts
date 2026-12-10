import { describe, expect, it } from "vitest";
import { applyResults, enqueue, readQueue, type PendingOp } from "./queue";

function memory() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
}
const op = (key: string, kind: PendingOp["kind"], readingId?: string): PendingOp =>
  ({ key, kind, shiftId: "s1", readingId, fields: {}, label: key, userId: "u1", createdAt: 0 });

describe("file hors ligne", () => {
  it("garde la dernière relève d'un même pistolet et cumule les versements", () => {
    const s = memory();
    enqueue(op("a", "reading", "r1"), s);
    enqueue(op("b", "reading", "r1"), s);
    enqueue(op("c", "payment"), s);
    enqueue(op("d", "payment"), s);
    expect(readQueue(s).map((o) => o.key)).toEqual(["b", "c", "d"]);
  });

  it("retire les saisies synchronisées et garde les erreurs", () => {
    const s = memory();
    enqueue(op("a", "payment"), s);
    enqueue(op("b", "payment"), s);
    enqueue(op("c", "payment"), s);
    applyResults({ a: null, b: "Montant invalide." }, s);
    const left = readQueue(s);
    expect(left.map((o) => o.key)).toEqual(["b", "c"]);
    expect(left[0].error).toBe("Montant invalide.");
    expect(left[1].error).toBeUndefined();
  });

  it("résiste à un stockage corrompu", () => {
    const s = memory();
    s.setItem("station-piste:file-hors-ligne", "{oops");
    expect(readQueue(s)).toEqual([]);
  });
});
