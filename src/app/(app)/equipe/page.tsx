import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { ROLE_LABELS, type MemberRole } from "@/lib/format";
import { failTo } from "@/lib/flash";
import { ErrorBanner } from "@/components/ErrorBanner";

const COMPANY_WIDE: MemberRole[] = ["owner", "accountant"];

async function inviteMember(form: FormData) {
  "use server";
  const { supabase, company, isOwner } = await requireSession();
  if (!isOwner) failTo("/equipe", "Réservé au propriétaire.");

  const email = String(form.get("email")).trim().toLowerCase();
  const role = String(form.get("role")) as MemberRole;
  if (!(role in ROLE_LABELS)) failTo("/equipe", "Rôle invalide.");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) failTo("/equipe", "Adresse e-mail invalide.");
  const stationId = COMPANY_WIDE.includes(role) ? null : String(form.get("station_id") || "") || null;

  // Invite (ou retrouve) l'utilisateur, puis crée son rôle avec les droits du propriétaire (RLS).
  const admin = createAdminClient();
  let userId: string | undefined;
  const invite = await admin.auth.admin.inviteUserByEmail(email);
  if (invite.data.user) {
    userId = invite.data.user.id;
  } else {
    const { data } = await admin.auth.admin.listUsers({ perPage: 1000 });
    userId = data.users.find((u) => u.email?.toLowerCase() === email)?.id;
  }
  if (!userId) failTo("/equipe", invite.error?.message ?? "Invitation impossible.");

  const { error } = await supabase.from("memberships").insert({
    company_id: company.id,
    user_id: userId,
    role,
    station_id: stationId,
    full_name: String(form.get("full_name") ?? "").trim() || null,
    phone: String(form.get("phone") ?? "").trim() || null,
  });
  if (error) failTo("/equipe", error.message.includes("memberships_company_id_user_id_station_id_key") ? "Cette personne a déjà ce rôle sur cette station." : error.message);
  revalidatePath("/equipe");
  redirect("/equipe?ok=1");
}

async function removeMember(id: string) {
  "use server";
  const { supabase, userId } = await requireSession();
  const { data: m } = await supabase.from("memberships").select("user_id, role").eq("id", id).single();
  if (m?.user_id === userId && m.role === "owner") failTo("/equipe", "Vous ne pouvez pas retirer votre propre rôle de propriétaire.");
  const { error } = await supabase.from("memberships").delete().eq("id", id);
  if (error) failTo("/equipe", error.message);
  revalidatePath("/equipe");
}

export default async function EquipePage(props: PageProps<"/equipe">) {
  const { erreur, ok } = await props.searchParams;
  const { supabase, isOwner, company, userId } = await requireSession();
  if (!isOwner) redirect("/");

  const [{ data: members }, { data: stations }] = await Promise.all([
    supabase.from("memberships").select("id, role, full_name, phone, station_id, user_id").eq("company_id", company.id).order("role"),
    supabase.from("stations").select("id, name").eq("company_id", company.id).order("name"),
  ]);
  const stationName = (id: string | null) => (id ? stations?.find((s) => s.id === id)?.name ?? "?" : "Toutes les stations");

  return (
    <>
      <section className="card space-y-3">
        <h1 className="text-xl font-bold">Équipe</h1>
        <ErrorBanner message={typeof erreur === "string" ? erreur : undefined} />
        {ok && <p className="rounded-lg bg-emerald-50 p-2 text-sm text-emerald-800">Invitation envoyée.</p>}
        <ul className="divide-y">
          {members?.map((m) => (
            <li key={m.id} className="flex items-center justify-between gap-2 py-2">
              <div>
                <p className="font-medium">{m.full_name ?? "Sans nom"} {m.phone && <span className="text-sm text-slate-500">· {m.phone}</span>}</p>
                <p className="text-sm text-slate-500">{ROLE_LABELS[m.role as MemberRole]} · {stationName(m.station_id)}</p>
              </div>
              {m.user_id === userId && m.role === "owner"
                ? <span className="text-sm text-slate-500">vous</span>
                : <form action={removeMember.bind(null, m.id)}><button className="btn-secondary">Retirer</button></form>}
            </li>
          ))}
        </ul>
      </section>

      <section className="card space-y-3">
        <h2 className="font-semibold">Inviter un membre</h2>
        <form action={inviteMember} className="grid gap-3 sm:grid-cols-2">
          <label><span className="label">Nom</span><input name="full_name" className="input" /></label>
          <label><span className="label">Téléphone</span><input name="phone" type="tel" className="input" placeholder="77 000 00 00" /></label>
          <label><span className="label">E-mail</span><input name="email" type="email" required className="input" /></label>
          <label><span className="label">Rôle</span>
            <select name="role" className="input" defaultValue="supervisor">
              {Object.entries(ROLE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select></label>
          <label><span className="label">Station (ignorée pour propriétaire et comptable)</span>
            <select name="station_id" className="input">
              <option value="">Toutes les stations</option>
              {stations?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select></label>
          <div className="flex items-end"><button className="btn-primary">Envoyer l&apos;invitation</button></div>
        </form>
        <p className="text-xs text-slate-500">La personne reçoit un e-mail pour choisir son mot de passe.</p>
      </section>
    </>
  );
}
