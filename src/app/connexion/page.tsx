"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { useSearchParams } from "next/navigation";
import { authenticate } from "./actions";

type State = { error?: string; info?: string } | undefined;

export default function ConnexionPage() {
  const [mode, setMode] = useState<"in" | "up">("in");
  const linkError = useSearchParams().get("erreur") === "lien";
  const [state, action, pending] = useActionState<State, FormData>(authenticate, undefined);

  return (
    <main className="min-h-dvh flex items-center justify-center p-4 bg-slate-50">
      <div className="w-full max-w-sm bg-white rounded-2xl shadow p-6 space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Station Piste</h1>
          <p className="text-sm text-slate-500">Gestion de station-service</p>
        </div>
        <form action={action} className="space-y-3">
          <input type="hidden" name="mode" value={mode} />
          <input name="email" type="email" required placeholder="Adresse e-mail" className="input" autoComplete="email" />
          <input name="password" type="password" required minLength={8} placeholder="Mot de passe" className="input"
            autoComplete={mode === "in" ? "current-password" : "new-password"} />
          {linkError && !state && <p className="text-sm text-red-600">Lien expiré ou invalide. Demandez une nouvelle invitation.</p>}
          {state?.error && <p className="text-sm text-red-600">{state.error}</p>}
          {state?.info && <p className="text-sm text-emerald-700">{state.info}</p>}
          <button disabled={pending} className="btn-primary w-full">
            {mode === "in" ? "Se connecter" : "Créer mon compte"}
          </button>
        </form>
        <div className="flex flex-col gap-2 text-sm">
          {mode === "in" && <Link href="/mot-de-passe-oublie" className="text-blue-700 underline">Mot de passe oublié ?</Link>}
          <button type="button" onClick={() => setMode(mode === "in" ? "up" : "in")} className="text-left text-blue-700 underline">
            {mode === "in" ? "Pas encore de compte ? Créer un compte" : "Déjà un compte ? Se connecter"}
          </button>
        </div>
      </div>
    </main>
  );
}
