"use client";

import { useContext, useEffect, useRef, useState } from "react";
import { FormPending } from "./FormPending";
import { useFormStatus } from "react-dom";

type Props = {
  children: React.ReactNode;
  className?: string;
  pendingLabel?: string;
  doneLabel?: string;
};

/**
 * Bouton d'envoi pour les formulaires à server action :
 * affiche « Enregistrement… » pendant l'envoi, puis « Enregistré ✓ » 2 s.
 */
export function SubmitButton({
  children,
  className = "btn-primary",
  pendingLabel = "Enregistrement…",
  doneLabel = "Enregistré ✓",
}: Props) {
  const status = useFormStatus();
  const outer = useContext(FormPending);
  const pending = status.pending || outer;
  const wasPending = useRef(false);
  const [done, setDone] = useState(false);

  // Fin d'envoi (en cours → terminé) : on affiche la confirmation.
  useEffect(() => {
    if (pending) {
      wasPending.current = true;
      return;
    }
    if (!wasPending.current) return;
    wasPending.current = false;
    const t = setTimeout(() => setDone(true), 0);
    return () => clearTimeout(t);
  }, [pending]);

  // La confirmation disparaît après 2 s (relancé si la page est réaffichée).
  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => setDone(false), 2000);
    return () => clearTimeout(t);
  }, [done]);

  const showDone = done && !pending;

  return (
    <button
      type="submit"
      disabled={pending}
      aria-live="polite"
      className={`${className} disabled:opacity-60 ${showDone ? "!bg-green-600 !text-white !border-green-600" : ""}`}
    >
      {pending ? pendingLabel : showDone ? doneLabel : children}
    </button>
  );
}
