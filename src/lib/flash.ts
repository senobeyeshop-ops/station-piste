import { redirect } from "next/navigation";
import { humanizeDbError } from "./errors";

/** Redirige vers la page avec un message d'erreur lisible (affiché par <ErrorBanner>). */
export function failTo(path: string, message: string): never {
  const sep = path.includes("?") ? "&" : "?";
  redirect(`${path}${sep}erreur=${encodeURIComponent(humanizeDbError(message))}`);
}
