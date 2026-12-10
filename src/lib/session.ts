import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import type { MemberRole } from "@/lib/format";

export type Membership = {
  id: string;
  company_id: string;
  role: MemberRole;
  station_id: string | null;
  full_name: string | null;
  companies: { id: string; name: string } | null;
};

export const COMPANY_COOKIE = "entreprise";

/** Ordre d'importance des rôles, pour afficher le rôle principal. */
const ROLE_RANK: MemberRole[] = ["owner", "manager", "accountant", "supervisor", "attendant"];

/**
 * Utilisateur connecté, ses rôles et l'entreprise active (choisie par cookie
 * quand il appartient à plusieurs entreprises). Redirige si besoin.
 */
export async function requireSession() {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) redirect("/connexion");

  const { data: memberships } = await supabase
    .from("memberships")
    .select("id, company_id, role, station_id, full_name, companies(id, name)")
    .eq("user_id", userId)
    .returns<Membership[]>();

  if (!memberships || memberships.length === 0) redirect("/demarrage");

  // Par défaut : l'entreprise où l'on a le rôle le plus élevé, puis par nom.
  const rank = (id: string) => Math.min(...memberships.filter((m) => m.company_id === id).map((m) => ROLE_RANK.indexOf(m.role)));
  const companies = [...new Map(memberships.map((m) => [m.company_id, m.companies!])).values()]
    .sort((a, b) => rank(a.id) - rank(b.id) || a.name.localeCompare(b.name, "fr"));
  const wanted = (await cookies()).get(COMPANY_COOKIE)?.value;
  const company = companies.find((c) => c.id === wanted) ?? companies[0];
  const mine = memberships.filter((m) => m.company_id === company.id);
  const role = [...mine].sort((a, b) => ROLE_RANK.indexOf(a.role) - ROLE_RANK.indexOf(b.role))[0].role;
  const isOwner = mine.some((m) => m.role === "owner");
  return { supabase, userId, memberships: mine, companies, company, role, isOwner, now: Date.now() };
}
