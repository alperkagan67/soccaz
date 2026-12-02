"use server";

import { begrenzer } from "@/lib/abfrage-limit";
import { AUF_ANFRAGE_HINWEIS, keineHalleMeldung } from "@/lib/zeitwahl";
import { parseBerlinLocal, toBerlinInputValue } from "@/lib/time";
import { CITIES } from "@/lib/validation";
import { getCurrentUser } from "./session";
import { assertBereichOffen } from "./turnier-only";
import { zeitInStadt } from "./venue-availability";

// Lese-Aktion für den Hinweis beim Wählen einer Zeit (Vertrag 011 AC-12, Option A): "Ist zu dieser Zeit in der Stadt eine Halle frei? Wenn nicht: nächste freie Zeit."
// Nur lesend, ohne Personendaten, nur für angemeldete Konten (keine Stadt-Aufzählung für Gäste), mit Rate-Limit je Konto (im Speicher dieses Prozesses; die Prüfung beim Speichern bleibt maßgeblich).

export type ZeitHinweisAntwort = { art: "frei" | "auf-anfrage" | "keine-halle-frei" | "keine-hallen"; text: string | null; naechste: string | null } | { fehler: string };

const zuVieleAbfragen = begrenzer(30, 60_000); // höchstens 30 Abfragen je Konto und Minute

export async function zeitHinweisAction(stadt: string, startsAt: string, durationMin: number): Promise<ZeitHinweisAntwort> {
  await assertBereichOffen(); // TURNIER_ONLY: Spielsuche und Lobby sind gesperrt, der Hinweis gehört dazu
  const user = await getCurrentUser();
  if (!user || user.bannedAt) return { fehler: "Bitte melde dich an." };
  if (zuVieleAbfragen(user.id)) return { fehler: "Zu viele Abfragen. Bitte warte einen Moment." };
  if (typeof stadt !== "string" || !(CITIES as readonly string[]).includes(stadt)) return { fehler: "Bitte wähle eine Stadt." };
  const zeit = typeof startsAt === "string" ? parseBerlinLocal(startsAt) : null;
  if (!zeit) return { fehler: "Bitte gib Datum und Uhrzeit an." };
  if (!Number.isInteger(durationMin) || durationMin < 15 || durationMin > 240) return { fehler: "Ungültige Dauer." };
  const z = await zeitInStadt(stadt, zeit, durationMin, { ab: new Date(Date.now() + 24 * 3_600_000) });
  const text = z.art === "keine-halle-frei" ? keineHalleMeldung(stadt, z.naechste) : z.art === "auf-anfrage" ? AUF_ANFRAGE_HINWEIS : null;
  return { art: z.art, text, naechste: z.naechste ? toBerlinInputValue(z.naechste) : null };
}
