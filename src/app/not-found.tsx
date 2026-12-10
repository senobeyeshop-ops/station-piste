import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-md p-6 space-y-4">
      <h1 className="text-2xl font-bold">Page introuvable</h1>
      <p>Cette page n&apos;existe pas, ou vous n&apos;y avez pas accès avec ce compte.</p>
      <Link href="/" className="btn-primary inline-block">Retour au tableau de bord</Link>
    </main>
  );
}
