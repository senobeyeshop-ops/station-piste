import Link from "next/link";
import { Suspense } from "react";
import { requireSession } from "@/lib/session";
import { ROLE_LABELS } from "@/lib/format";
import { signOut } from "@/app/connexion/actions";

async function Header() {
  const { company, memberships, isOwner } = await requireSession();
  const role = memberships[0].role;
  return (
    <>
      <div className="mx-auto max-w-4xl px-4 py-3 flex items-center justify-between gap-2">
        <div>
          <Link href="/" className="font-bold">{company.name}</Link>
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

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh">
      <header className="bg-blue-800 text-white min-h-[88px]">
        <Suspense fallback={<div className="mx-auto max-w-4xl px-4 py-3 font-bold">Station Piste</div>}>
          <Header />
        </Suspense>
      </header>
      <main className="mx-auto max-w-4xl p-4 space-y-4">{children}</main>
    </div>
  );
}
