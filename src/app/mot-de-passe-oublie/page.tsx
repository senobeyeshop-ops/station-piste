import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

async function sendReset(form: FormData) {
  "use server";
  const email = String(form.get("email") ?? "").trim();
  if (email) {
    const h = await headers();
    const origin = process.env.NEXT_PUBLIC_SITE_URL ?? `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
    const supabase = await createClient();
    // On ne dit jamais si l'adresse existe : même réponse dans tous les cas.
    await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${origin}/auth/confirm?type=recovery&next=/mot-de-passe`,
    });
  }
  redirect("/mot-de-passe-oublie?envoye=1");
}

export default async function MotDePasseOubliePage(props: PageProps<"/mot-de-passe-oublie">) {
  const { envoye } = await props.searchParams;
  return (
    <main className="min-h-dvh flex items-center justify-center p-4">
      <form action={sendReset} className="w-full max-w-sm card space-y-3">
        <h1 className="text-xl font-bold">Mot de passe oublié</h1>
        {envoye ? (
          <p className="text-sm text-emerald-800">
            Si un compte existe pour cette adresse, un lien de réinitialisation vient d&apos;être envoyé. Pensez à vérifier les courriers indésirables.
          </p>
        ) : (
          <p className="text-sm text-slate-600">Saisissez votre e-mail, vous recevrez un lien pour choisir un nouveau mot de passe.</p>
        )}
        <input name="email" type="email" required placeholder="E-mail" className="input" autoComplete="email" />
        <button className="btn-primary w-full">Envoyer le lien</button>
        <Link href="/connexion" className="block text-center text-sm text-blue-700">← Retour à la connexion</Link>
      </form>
    </main>
  );
}
