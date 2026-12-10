import { redirect } from "next/navigation";
import { failTo } from "@/lib/flash";
import { ErrorBanner } from "@/components/ErrorBanner";
import { createClient } from "@/lib/supabase/server";

async function createCompany(form: FormData) {
  "use server";
  const supabase = await createClient();
  const { error } = await supabase.rpc("create_company", {
    p_name: String(form.get("name") ?? "").trim(),
    p_full_name: String(form.get("full_name") ?? "").trim() || null,
  });
  if (error) failTo("/demarrage", error.message);
  redirect("/stations/nouvelle");
}

export default async function DemarragePage(props: PageProps<"/demarrage">) {
  const { erreur } = await props.searchParams;
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) redirect("/connexion");
  const { count } = await supabase.from("memberships").select("id", { count: "exact", head: true });
  if (count && count > 0) redirect("/");

  return (
    <main className="min-h-dvh flex items-center justify-center p-4 bg-slate-50">
      <form action={createCompany} className="w-full max-w-sm bg-white rounded-2xl shadow p-6 space-y-4">
        <h1 className="text-xl font-bold">Bienvenue</h1>
        <ErrorBanner message={erreur} />
        <p className="text-sm text-slate-600">
          Créez votre entreprise. Vous en serez le propriétaire et pourrez ensuite ajouter vos stations et votre équipe.
        </p>
        <label className="block">
          <span className="label">Nom de l&apos;entreprise</span>
          <input name="name" required className="input" placeholder="Ex. : Gueye Pétrole SARL" />
        </label>
        <label className="block">
          <span className="label">Votre nom</span>
          <input name="full_name" className="input" placeholder="Prénom Nom" />
        </label>
        <button className="btn-primary w-full">Créer l&apos;entreprise</button>
      </form>
    </main>
  );
}
