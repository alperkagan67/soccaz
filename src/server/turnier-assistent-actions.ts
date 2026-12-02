"use server";

import { redirect } from "next/navigation";
import { db } from "@/db";
import { EIGENE_HALLE, anmeldeschluss, beginn, eigeneHalleOhneKosten, hallenzeit } from "@/lib/turnier-assistent";
import { nextQuarterHourInput } from "@/lib/time";
import type { ActionState } from "@/lib/validation";
import { priceFor } from "./pricing";
import { requireUser } from "./session";
import { cardPaymentsEnabled } from "./settings";
import { assistentAn, halleFuerAssistent } from "./turnier-assistent";
import { createTournamentAction } from "./tournament-actions";

const HALLE_WEG = "Diese Halle ist nicht mehr wählbar. Bitte wähle eine andere.";

/**
 * Abschluss des Assistenten. Der Browser schickt NIE einen Preis: er nennt nur die Halle, den Stundenpreis liest der Server selbst aus ihrer Preisregel (60 Minuten).
 * Alles andere (Berechtigung, Grenzen, Fristen, Zahlungen AUS = kostenlos) prüft unverändert createTournamentAction.
 */
export async function turnierAusAssistentAction(_prev: ActionState, f: FormData): Promise<ActionState> {
  await requireUser("/app/turniere/neu");
  if (!(await assistentAn())) return { error: "Diese Seite ist gerade ausgeschaltet. Bitte lade sie neu." };

  const werte = Object.fromEntries([...f.entries()].filter((e): e is [string, string] => typeof e[1] === "string"));
  const daten = new FormData();
  for (const feld of ["name", "city", "maxTeams", "matchMinutes", "gapMinutes", "public"]) daten.set(feld, werte[feld] ?? "");
  daten.set("startsAt", beginn(werte));
  daten.set("registrationDeadline", anmeldeschluss(werte, nextQuarterHourInput()));
  daten.set("durationHours", String(hallenzeit(werte) / 60));

  // hourlyRent wird NUR hier und NUR aus der Datenbank gesetzt; was der Browser dazu schickt, erreicht die Aktion nicht (die Liste oben ist abschließend)
  if (werte.venueId === EIGENE_HALLE) {
    daten.set("venueText", werte.venueText ?? "");
    // leer = Standardpreis wie im bisherigen Formular; ist mit eigener Halle kein Hallenpreis möglich, ist das Turnier ohne Hallenkosten (so steht es vorher auf der Seite)
    const standard = await priceFor(db, null, 60).catch(() => null);
    if (eigeneHalleOhneKosten(await cardPaymentsEnabled(), standard?.priceCents ?? null)) daten.set("hourlyRent", "0");
  } else {
    const halle = await halleFuerAssistent(werte.venueId ?? "");
    if (!halle) return { error: HALLE_WEG, fieldErrors: { venueId: HALLE_WEG } };
    daten.set("venueId", halle.id);
    daten.set("city", halle.city);
    daten.set("hourlyRent", (halle.price60Cents / 100).toFixed(2).replace(".", ","));
  }
  let antwort: ActionState;
  try {
    antwort = await createTournamentAction(undefined, daten);
  } catch (e) {
    // createTournamentAction endet mit redirect("/turniere/<id>"): der Assistent leitet stattdessen auf die Abschlussseite im selben Look um (die Turnierseite bleibt über dort erreichbar)
    const digest = (e as { digest?: unknown })?.digest;
    const treffer = typeof digest === "string" ? /^NEXT_REDIRECT;[^;]*;\/turniere\/([0-9a-f-]{36});/.exec(digest) : null;
    if (treffer) redirect(`/app/turniere/neu/fertig/${treffer[1]}`);
    throw e;
  }
  if (!antwort?.fieldErrors) return antwort;
  // Feldnamen des bisherigen Formulars auf die Felder des Assistenten abbilden, damit der Fehler im richtigen Schritt steht
  const namen: Record<string, string> = { durationHours: "dauer", hourlyRent: "venueId" };
  return { ...antwort, fieldErrors: Object.fromEntries(Object.entries(antwort.fieldErrors).map(([k, v]) => [namen[k] ?? k, v])) };
}
