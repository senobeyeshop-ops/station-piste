import { redirect } from "next/navigation";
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

/** Utilisateur connecté + ses rôles. Redirige vers la connexion ou le démarrage si besoin. */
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

  const company = memberships[0].companies!;
  const isOwner = memberships.some((m) => m.company_id === company.id && m.role === "owner");
  return { supabase, userId, memberships, company, isOwner, now: Date.now() };
}
