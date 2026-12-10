"use client";

import { switchCompany } from "@/app/(app)/actions";

/** Liste des entreprises du compte ; le changement s'applique dès la sélection. */
export function CompanySwitcher({ companies, current }: { companies: { id: string; name: string }[]; current: string }) {
  return (
    <form action={switchCompany}>
      <select name="company_id" defaultValue={current} aria-label="Entreprise"
        onChange={(e) => e.currentTarget.form?.requestSubmit()}
        className="max-w-[14rem] rounded bg-blue-700 px-1 py-0.5 font-bold text-white">
        {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
      <noscript><button className="ml-1 text-xs underline">Changer</button></noscript>
    </form>
  );
}
