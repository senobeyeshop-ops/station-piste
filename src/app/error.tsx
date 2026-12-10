"use client";

import Link from "next/link";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const offline = typeof navigator !== "undefined" && !navigator.onLine;
  return (
    <main className="mx-auto max-w-md p-6 space-y-4">
      <h1 className="text-2xl font-bold">{offline ? "Pas de réseau" : "Une erreur est survenue"}</h1>
      <p>
        {offline
          ? "La connexion est coupée. Vos saisies sur le shift restent gardées sur l'appareil."
          : "L'opération n'a pas abouti. Réessayez ; si le problème continue, prévenez le gérant."}
      </p>
      <div className="flex gap-3">
        <button onClick={reset} className="btn-primary">Réessayer</button>
        <Link href="/" className="btn-secondary">Tableau de bord</Link>
      </div>
    </main>
  );
}
