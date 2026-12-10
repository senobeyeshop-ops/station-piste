"use client";

import { createContext } from "react";

/** Envoi en cours pour les formulaires qui gèrent eux-mêmes leur envoi (onSubmit). */
export const FormPending = createContext(false);
