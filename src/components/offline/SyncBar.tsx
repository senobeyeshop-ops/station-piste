"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { applyResults, isNetworkError, readQueue, removeOp } from "@/lib/offline/queue";
import { replayQueue } from "@/app/(app)/shifts/[shiftId]/actions";
import { useOnline, useQueue } from "./useOnline";

/** Bandeau d'état du réseau et de la file d'attente, avec synchronisation automatique. */
export function SyncBar({ userId }: { userId: string }) {
  const online = useOnline();
  const queue = useQueue().filter((o) => o.userId === userId);
  const router = useRouter();
  const [syncing, setSyncing] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const busy = useRef(false);

  const sync = useCallback(async () => {
    const ops = readQueue().filter((o) => !o.error && o.userId === userId);
    if (busy.current || ops.length === 0 || !navigator.onLine) return;
    busy.current = true;
    setSyncing(true);
    setFailed(null);
    try {
      applyResults(await replayQueue(ops.map(({ key, kind, shiftId, readingId, fields }) => ({ key, kind, shiftId, readingId, fields }))));
      router.refresh();
    } catch (e) {
      setFailed(isNetworkError(e) ? "Réseau instable, nouvel essai au prochain retour de connexion." : "Envoi impossible pour le moment. Rechargez la page puis réessayez.");
    } finally {
      busy.current = false;
      setSyncing(false);
    }
  }, [router, userId]);

  // Envoi au chargement de la page et à chaque retour du réseau.
  useEffect(() => {
    const run = () => void sync();
    const t = setTimeout(run, 0);
    window.addEventListener("online", run);
    return () => {
      clearTimeout(t);
      window.removeEventListener("online", run);
    };
  }, [sync]);

  const waiting = queue.filter((o) => !o.error);
  const errors = queue.filter((o) => o.error);
  if (online && queue.length === 0 && !failed) return null;

  return (
    <div className={`text-sm ${online ? "bg-amber-50 text-amber-900" : "bg-slate-800 text-white"}`} role="status">
      <div className="mx-auto max-w-4xl px-4 py-2 space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>
            {online ? "En ligne" : "Hors ligne : les pages déjà ouvertes restent consultables"}
            {waiting.length > 0 && ` · ${waiting.length} saisie(s) en attente d'envoi`}
          </span>
          {online && waiting.length > 0 && (
            <button onClick={() => void sync()} disabled={syncing} className="underline">
              {syncing ? "Envoi…" : "Envoyer maintenant"}
            </button>
          )}
        </div>
        {failed && <p>{failed}</p>}
        {errors.map((o) => (
          <p key={o.key} className="text-red-700">
            Refusé : {o.label} · {o.error}{" "}
            <button onClick={() => removeOp(o.key)} className="underline">Retirer</button>
          </p>
        ))}
      </div>
    </div>
  );
}
