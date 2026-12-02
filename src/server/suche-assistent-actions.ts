"use server";

// Abschluss des Assistenten „Spiel suchen“: leitet die Antworten an die BESTEHENDEN Server-Aktionen weiter, je nach Weg
//  - fester Termin: createRequestAction (src/server/actions.ts), flexibel: joinQueueAction (src/server/matchmaking-actions.ts).
// Hier steht keine eigene Berechtigungs-, Zeit- oder Zahlungslogik: Anmeldung, Captain-Recht, Vorlauf, Obergrenzen und TURNIER_ONLY prüfen die beiden Aktionen wie bisher.
// Geschickt werden nur die Felder, die der gewählte Weg kennt (felderFuerAktion); ein unbekannter Weg wird abgewiesen.
import { felderFuerAktion, istArt } from "@/lib/suche-assistent";
import type { ActionState } from "@/lib/validation";
import { createRequestAction } from "./actions";
import { joinQueueAction } from "./matchmaking-actions";
import { assertBereichOffen } from "./turnier-only";

export async function sucheAssistentAction(prev: ActionState, formData: FormData): Promise<ActionState> {
  await assertBereichOffen(); // TURNIER_ONLY: gesperrter Bereich (die beiden Aktionen prüfen es ebenfalls)
  const art = formData.get("art");
  if (!istArt(art)) return { error: "Bitte wähle, ob du einen festen Termin hast oder flexibel bist.", fieldErrors: { art: "Bitte wähle einen Weg." } };
  const sauber = new FormData();
  for (const name of felderFuerAktion(art)) {
    const wert = formData.get(name);
    sauber.set(name, typeof wert === "string" ? wert : ""); // der Baustein schickt nur berührte Felder; die Aktionen erwarten jedes Feld (leer = nicht angegeben)
  }
  return art === "fest" ? createRequestAction(prev, sauber) : joinQueueAction(prev, sauber);
}
