"use server";

import { revalidatePath } from "next/cache";
import { parseOeffnungszeiten, parseSperre } from "@/lib/halle-kalender";
import type { ActionState } from "@/lib/validation";
import { requireUser } from "./session";
import { DomainError } from "./teams";
import { addClosure, removeClosure, setOpeningHours } from "./venue-calendar";

// Hallenseite "Öffnungszeiten und Sperrzeiten" (Vertrag 011 AC-12). Die Nutzer-ID kommt aus der Sitzung; den Zugang zur Halle prüft der Server in der Transaktion (fremde und unbekannte Halle: dieselbe Meldung).
// Wie die Zusage zu Turnieren bleibt die Seite im Turnier-Betrieb für Konten mit Hallenzugang offen.
const PFAD = "/halle/kalender";
const UNGUELTIG = "Bitte prüfe die markierten Felder.";

async function ausfuehren(fn: (userId: string) => Promise<void>): Promise<ActionState> {
  const user = await requireUser(PFAD);
  try {
    await fn(user.id);
  } catch (error) {
    if (error instanceof DomainError) return { error: error.message };
    throw error;
  }
  revalidatePath(PFAD);
  revalidatePath("/halle");
  return { ok: true };
}

export async function saveOpeningHoursAction(venueId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const p = parseOeffnungszeiten(formData);
  if (!p.ok) return { error: UNGUELTIG, fieldErrors: p.errors };
  return ausfuehren((userId) => setOpeningHours(userId, venueId, p.zeiten));
}

export async function addClosureAction(venueId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const p = parseSperre(formData);
  if (!p.ok) return { error: UNGUELTIG, fieldErrors: p.errors };
  return ausfuehren(async (userId) => {
    await addClosure(userId, venueId, p.von, p.bis);
  });
}

export async function removeClosureAction(venueId: string, closureId: string): Promise<ActionState> {
  return ausfuehren((userId) => removeClosure(userId, venueId, closureId));
}
