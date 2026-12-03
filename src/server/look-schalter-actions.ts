"use server";

import { revalidatePath } from "next/cache";
import type { ActionState } from "@/lib/validation";
import { setLookSchalter } from "./look-schalter-admin";
import { requirePermission } from "./session";
import { DomainError } from "./teams";

/** Look ein- oder ausschalten. Nur Admin 1: Wächter der Aktion UND Prüfung in der Transaktion. `an` kommt vom Browser und wird deshalb geprüft. */
export async function setLookSchalterAction(an: boolean): Promise<ActionState> {
  const user = await requirePermission("owner", "/admin/einstellungen");
  if (typeof an !== "boolean") return { error: "Ungültige Eingabe." };
  try {
    await setLookSchalter(user.id, an);
  } catch (error) {
    if (error instanceof DomainError) return { error: error.message };
    throw error;
  }
  revalidatePath("/", "layout"); // der Schalter wirkt auf alle Seiten
  return { ok: true };
}
