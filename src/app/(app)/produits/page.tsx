import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/session";
import { failTo } from "@/lib/flash";
import { ErrorBanner } from "@/components/ErrorBanner";
import { SubmitButton } from "@/components/SubmitButton";

async function addProduct(form: FormData) {
  "use server";
  const { supabase, company } = await requireSession();
  const { error } = await supabase.from("products").insert({
    company_id: company.id,
    name: String(form.get("name")).trim(),
    code: String(form.get("code") ?? "").trim() || null,
    color: String(form.get("color") ?? "") || null,
  });
  if (error) failTo("/produits", error.message.includes("products_company_id_name_key") ? "Ce produit existe déjà." : error.message);
  revalidatePath("/produits");
}

async function toggleProduct(id: string, active: boolean) {
  "use server";
  const { supabase } = await requireSession();
  const { error } = await supabase.from("products").update({ is_active: active }).eq("id", id);
  if (error) failTo("/produits", error.message.includes("products_company_id_name_key") ? "Ce produit existe déjà." : error.message);
  revalidatePath("/produits");
}

export default async function ProduitsPage(props: PageProps<"/produits">) {
  const { erreur } = await props.searchParams;
  const { supabase, isOwner, company } = await requireSession();
  if (!isOwner) redirect("/");
  const { data: products } = await supabase.from("products").select("*").eq("company_id", company.id).order("name");

  return (
    <section className="card space-y-3">
      <h1 className="text-xl font-bold">Produits</h1>
      <ErrorBanner message={erreur} />
      <ul className="divide-y">
        {products?.map((p) => (
          <li key={p.id} className="flex items-center justify-between py-2">
            <span className="flex items-center gap-2">
              <span className="inline-block h-3 w-3 rounded-full" style={{ background: p.color ?? "#94a3b8" }} />
              {p.name} {p.code && <span className="text-xs text-slate-500">({p.code})</span>}
              {!p.is_active && <span className="text-xs text-slate-500">inactif</span>}
            </span>
            <form action={toggleProduct.bind(null, p.id, !p.is_active)}>
              <button className="btn-secondary">{p.is_active ? "Désactiver" : "Réactiver"}</button>
            </form>
          </li>
        ))}
      </ul>
      <form action={addProduct} className="flex flex-wrap items-end gap-2 border-t pt-3">
        <label className="w-40"><span className="label">Nom</span><input name="name" required className="input" placeholder="Pétrole lampant" /></label>
        <label className="w-24"><span className="label">Code</span><input name="code" className="input" /></label>
        <label><span className="label">Couleur</span><input type="color" name="color" defaultValue="#2563eb" className="h-11 w-14 rounded border" /></label>
        <SubmitButton className="btn-secondary mb-0.5">+ Produit</SubmitButton>
      </form>
    </section>
  );
}
