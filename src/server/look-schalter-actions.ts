"use server";

import { revalidatePath, updateTag } from "next/cache";
import type { ActionState } from "@/lib/validation";
import { setLookSchalter } from "./look-schalter-admin";
import { LOOK_SCHALTER_TAG } from "./look-schalter-cache";
import { SchonImStandError } from "./look-schalter-fehler";
import { requirePermission } from "./session";
import { DomainError } from "./teams";

function erneuern(): void {
  updateTag(LOOK_SCHALTER_TAG); // der Hinweis im ersten HTML folgt sofort (Schalter im Cache, src/server/look-schalter-cache.ts)
  revalidatePath("/", "layout"); // der Schalter wirkt auf alle Seiten
}

/** Look ein- oder ausschalten. Nur Admin 1: Wächter der Aktion UND Prüfung in der Transaktion. `an` kommt vom Browser und wird deshalb geprüft. */
export async function setLookSchalterAction(an: boolean): Promise<ActionState> {
  const user = await requirePermission("owner", "/admin/einstellungen");
  if (typeof an !== "boolean") return { error: "Ungültige Eingabe." };
  try {
    await setLookSchalter(user.id, an);
  } catch (error) {
    if (error instanceof SchonImStandError) {
      erneuern(); // steht schon so (zum Beispiel direkt in der Datenbank geändert): der Klick holt den Wert trotzdem in den Cache
      return { error: error.message };
    }
    if (error instanceof DomainError) return { error: error.message };
    throw error;
  }
  erneuern();
  return { ok: true };
}
