import Link from "next/link";
import { Suspense } from "react";
import { requireSession } from "@/lib/session";
import { ROLE_LABELS } from "@/lib/format";
import { signOut } from "@/app/connexion/actions";
import { switchCompany } from "./actions";
import { SyncBar } from "@/components/offline/SyncBar";
import { OfflineUser } from "@/components/offline/OfflineUser";

async function Header() {
  const { company, companies, role, isOwner } = await requireSession();
  return (
    <>
      <div className="mx-auto max-w-4xl px-4 py-3 flex items-center justify-between gap-2">
        <div>
          {companies.length > 1 ? (
            <form action={switchCompany} className="flex items-center gap-1">
              <select name="company_id" defaultValue={company.id} className="rounded bg-blue-700 px-1 py-0.5 font-bold text-white">
                {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <button className="text-xs underline">Changer</button>
            </form>
          ) : (
            <Link href="/" className="font-bold">{company.name}</Link>
          )}
          <p className="text-xs text-blue-100">{ROLE_LABELS[role]}</p>
        </div>
        <form action={signOut}>
          <button className="text-sm underline">Déconnexion</button>
        </form>
      </div>
      <nav className="mx-auto max-w-4xl px-4 pb-2 flex gap-4 text-sm">
        <Link href="/">Tableau de bord</Link>
        <Link href="/stations">Stations</Link>
        {isOwner && <Link href="/produits">Produits</Link>}
        {isOwner && <Link href="/equipe">Équipe</Link>}
      </nav>
    </>
  );
}

async function Offline({ children }: { children: React.ReactNode }) {
  const { userId } = await requireSession();
  return (
    <OfflineUser userId={userId}>
      <SyncBar userId={userId} />
      <main className="mx-auto max-w-4xl p-4 space-y-4">{children}</main>
    </OfflineUser>
  );
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh">
      <header className="bg-blue-800 text-white min-h-[88px]">
        <Suspense fallback={<div className="mx-auto max-w-4xl px-4 py-3 font-bold">Station Piste</div>}>
          <Header />
        </Suspense>
      </header>
      <Suspense>
        <Offline>{children}</Offline>
      </Suspense>
    </div>
  );
}
