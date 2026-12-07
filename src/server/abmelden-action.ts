"use server";

import { abmelden } from "./abmelden";

/** Abmelden im Konto-Menü (Server-Aktion für das Formular im Menü). */
export async function abmeldenAction(): Promise<void> {
  await abmelden("/");
}
