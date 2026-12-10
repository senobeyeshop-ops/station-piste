"use client";

import { useState, useTransition } from "react";
import { useOfflineUser } from "./OfflineUser";
import { useQueue } from "./useOnline";
import { FormPending } from "@/components/FormPending";
import { enqueue, isNetworkError, type PendingOp } from "@/lib/offline/queue";

type Props = {
  action: (form: FormData) => Promise<void>;
  kind: PendingOp["kind"];
  shiftId: string;
  readingId?: string;
  label: string;
  className?: string;
  children: React.ReactNode;
};

/**
 * Formulaire de saisie qui marche aussi sans réseau : la saisie est gardée
 * sur l'appareil puis envoyée automatiquement au retour de la connexion.
 */
export function OfflineForm({ action, kind, shiftId, readingId, label, className, children }: Props) {
  const [pending, start] = useTransition();
  const [queuedKey, setQueuedKey] = useState<string | null>(null);
  const queue = useQueue();
  const queued = queuedKey !== null && queue.some((o) => o.key === queuedKey);
  const userId = useOfflineUser();

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    if (kind === "payment") data.set("id", crypto.randomUUID());

    const keep = () => {
      const key = crypto.randomUUID();
      enqueue({
        key, kind, shiftId, readingId, userId, createdAt: Date.now(),
        label: kind === "payment" ? `${label} de ${data.get("amount")} FCFA` : label,
        fields: Object.fromEntries([...data.entries()].map(([k, v]) => [k, String(v)])),
      });
      setQueuedKey(key);
      if (kind === "payment") form.reset();
    };

    setQueuedKey(null);
    if (!navigator.onLine) return keep();
    start(async () => {
      try {
        await action(data);
        if (kind === "payment") form.reset();
      } catch (err) {
        if (isNetworkError(err)) keep();
        else throw err;
      }
    });
  }

  return (
    <form onSubmit={onSubmit} className={className}>
      <FormPending.Provider value={pending}>
        <fieldset disabled={pending} className="contents">{children}</fieldset>
      </FormPending.Provider>
      {queued && (
        <p className="text-xs font-medium text-amber-700 sm:col-span-full">
          Pas de réseau : saisie gardée sur l&apos;appareil, envoi automatique au retour de la connexion.
        </p>
      )}
    </form>
  );
}
