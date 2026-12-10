import "server-only";
import { createClient } from "@supabase/supabase-js";

/** Client avec la clé secrète : réservé au serveur (invitations). Ne jamais importer côté client. */
export function createAdminClient() {
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key) throw new Error("SUPABASE_SECRET_KEY manquante");
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
