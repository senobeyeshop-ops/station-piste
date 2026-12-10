import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

async function setPassword(form: FormData) {
  "use server";
  const password = String(form.get("password") ?? "");
  if (password.length < 8 || password !== String(form.get("confirm") ?? "")) {
    redirect("/mot-de-passe?erreur=1");
  }
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) redirect("/mot-de-passe?erreur=1");
  redirect("/");
}

export default async function MotDePassePage(props: PageProps<"/mot-de-passe">) {
  const { erreur } = await props.searchParams;
  return (
    <main className="min-h-dvh flex items-center justify-center p-4">
      <form action={setPassword} className="w-full max-w-sm card space-y-3">
        <h1 className="text-xl font-bold">Choisissez votre mot de passe</h1>
        {erreur && <p className="text-sm text-red-700">Les deux mots de passe doivent être identiques et faire au moins 8 caractères.</p>}
        <input name="password" type="password" minLength={8} required placeholder="Mot de passe" className="input" autoComplete="new-password" />
        <input name="confirm" type="password" minLength={8} required placeholder="Confirmez" className="input" autoComplete="new-password" />
        <button className="btn-primary w-full">Enregistrer</button>
      </form>
    </main>
  );
}
