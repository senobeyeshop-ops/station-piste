"use client";

import { useEffect, useState } from "react";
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
  const { pending } = useFormStatus();
  const [prevPending, setPrevPending] = useState(pending);
  const [doneRun, setDoneRun] = useState(0); // 0 = rien à afficher

  // Passage « en cours » → « terminé » : on affiche la confirmation.
  if (prevPending !== pending) {
    setPrevPending(pending);
    setDoneRun((n) => (pending ? 0 : Math.abs(n) + 1));
  }

  useEffect(() => {
    if (doneRun === 0) return;
    const t = setTimeout(() => setDoneRun(0), 2000);
    return () => clearTimeout(t);
  }, [doneRun]);

  const done = doneRun !== 0;

  return (
    <button
      type="submit"
      disabled={pending}
      aria-live="polite"
      className={`${className} disabled:opacity-60 ${done ? "!bg-green-600 !text-white !border-green-600" : ""}`}
    >
      {pending ? pendingLabel : done ? doneLabel : children}
    </button>
  );
}
