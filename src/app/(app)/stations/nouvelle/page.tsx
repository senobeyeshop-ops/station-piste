import { redirect } from "next/navigation";
import { requireSession } from "@/lib/session";
import { failTo } from "@/lib/flash";
import { ErrorBanner } from "@/components/ErrorBanner";

async function createStation(form: FormData) {
  "use server";
  const { supabase, company } = await requireSession();
  const { data, error } = await supabase
    .from("stations")
    .insert({
      company_id: company.id,
      name: String(form.get("name")).trim(),
      brand: String(form.get("brand") ?? "").trim() || null,
      city: String(form.get("city") ?? "").trim() || null,
      address: String(form.get("address") ?? "").trim() || null,
    })
    .select("id")
    .single();
  if (error) failTo("/stations/nouvelle", error.message);
  redirect(`/stations/${data.id}`);
}

export default async function NouvelleStationPage(props: PageProps<"/stations/nouvelle">) {
  const { erreur } = await props.searchParams;
  const { isOwner } = await requireSession();
  if (!isOwner) redirect("/");
  return (
    <form action={createStation} className="card space-y-3 max-w-md">
      <h1 className="text-xl font-bold">Nouvelle station</h1>
      <ErrorBanner message={erreur} />
      <label className="block"><span className="label">Nom</span>
        <input name="name" required className="input" placeholder="Station Pikine" /></label>
      <label className="block"><span className="label">Réseau ou marque</span>
        <input name="brand" className="input" placeholder="Indépendant, Total, Vivo, Oryx, Elton…" /></label>
      <label className="block"><span className="label">Ville</span>
        <input name="city" className="input" /></label>
      <label className="block"><span className="label">Adresse</span>
        <input name="address" className="input" /></label>
      <p className="text-xs text-slate-500">Deux shifts (Jour 6 h–18 h, Nuit 18 h–6 h) sont créés automatiquement ; vous pourrez les modifier.</p>
      <button className="btn-primary">Créer la station</button>
    </form>
  );
}
