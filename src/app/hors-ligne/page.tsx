import Link from "next/link";

export const metadata = { title: "Hors ligne · Station Piste" };

export default function HorsLignePage() {
  return (
    <main className="mx-auto max-w-md p-6 space-y-4">
      <h1 className="text-2xl font-bold">Pas de réseau</h1>
      <p>
        Cette page n&apos;a pas encore été ouverte sur cet appareil, elle n&apos;est donc pas disponible sans connexion.
      </p>
      <p className="text-sm text-slate-600">
        Les pages déjà consultées (shift en cours, stations) restent accessibles. Les index et versements saisis
        hors ligne sont gardés sur l&apos;appareil et envoyés automatiquement au retour du réseau.
      </p>
      <Link href="/" className="btn-primary inline-block">Réessayer</Link>
    </main>
  );
}
