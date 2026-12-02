"use server";

import { revalidatePath } from "next/cache";
import type { ActionState } from "@/lib/validation";
import { requireUser } from "./session";
import { DomainError } from "./teams";
import { inviteColleague, removeColleague } from "./venue-access";

// Seite "Mitarbeiter" (Vertrag 011 v4, AC-17/18): Einladen und Entfernen durch die Halle. Die Nutzer-ID kommt aus der Sitzung; den Zugang zur Halle prüft der Server in der Transaktion (fremde und unbekannte Halle: dieselbe Meldung).
const PFAD = "/halle/mitarbeiter";

export async function inviteColleagueAction(venueId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser(PFAD);
  const email = String(formData.get("email") ?? "");
  if (!email.trim()) return { error: "Bitte trage die Google-E-Mail-Adresse ein.", fieldErrors: { email: "Bitte trage die E-Mail-Adresse ein." } };
  try {
    await inviteColleague(user.id, venueId, email);
  } catch (error) {
    if (error instanceof DomainError) return { error: error.message, fieldErrors: { email: error.message } };
    throw error;
  }
  revalidatePath(PFAD);
  return { ok: true };
}

export async function removeColleagueAction(venueId: string, accessId: string): Promise<ActionState> {
  const user = await requireUser(PFAD);
  try {
    await removeColleague(user.id, venueId, accessId);
  } catch (error) {
    if (error instanceof DomainError) return { error: error.message };
    throw error;
  }
  revalidatePath(PFAD);
  revalidatePath("/halle");
  return { ok: true };
}
