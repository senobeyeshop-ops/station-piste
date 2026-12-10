import Link from "next/link";
import { requireSession } from "@/lib/session";

export default async function StationsListPage() {
  const { supabase, isOwner, company } = await requireSession();
  const { data: stations } = await supabase
    .from("stations")
    .select("id, name, brand, city, is_active, tanks(count), pumps(count)")
    .eq("company_id", company.id)
    .order("name");

  return (
    <>
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold">Mes stations</h1>
        {isOwner && <Link href="/stations/nouvelle" className="btn-primary">+ Nouvelle station</Link>}
      </div>
      {!stations?.length && <p className="text-slate-600">Aucune station pour l&apos;instant.</p>}
      <ul className="grid gap-3 sm:grid-cols-2">
        {stations?.map((s) => (
          <li key={s.id}>
            <Link href={`/stations/${s.id}`} className="card block hover:ring-blue-400">
              <p className="font-semibold">{s.name}</p>
              <p className="text-sm text-slate-500">{[s.brand, s.city].filter(Boolean).join(" · ") || "—"}</p>
              <p className="mt-2 text-xs text-slate-500">
                {(s.tanks as unknown as { count: number }[])[0]?.count ?? 0} cuve(s) ·{" "}
                {(s.pumps as unknown as { count: number }[])[0]?.count ?? 0} pompe(s)
                {!s.is_active && " · inactive"}
              </p>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
