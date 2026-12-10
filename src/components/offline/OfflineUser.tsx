"use client";

import { createContext, useContext } from "react";

const Ctx = createContext<string>("");

/** Identifie l'utilisateur connecté : une saisie hors ligne n'est rejouée que pour son auteur. */
export function OfflineUser({ userId, children }: { userId: string; children: React.ReactNode }) {
  return <Ctx.Provider value={userId}>{children}</Ctx.Provider>;
}
export const useOfflineUser = () => useContext(Ctx);
