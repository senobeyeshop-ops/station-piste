/** Traduit les erreurs Postgres / Supabase en messages lisibles par l'équipe de piste. */
export function humanizeDbError(message: string): string {
  if (message.includes("index_fin_coherent")) {
    return "L'index de fin doit être supérieur ou égal à l'index de début (moins les retours en cuve).";
  }
  if (message.includes("deliveries_dip_")) return "Le jaugeage choisi n'appartient pas à cette cuve.";
  if (message.includes("row-level security")) return "Vous n'avez pas les droits pour cette action.";
  if (message.includes("shifts_one_open_per_station")) return "Un shift est déjà ouvert sur cette station.";
  if (message.includes("shifts_station_id_slot_id_business_date_key")) return "Ce shift existe déjà pour cette date.";
  return message;
}
