// Regeln der Wahl "Profil für Gäste (ohne Anmeldung) sichtbar" (Entscheid t2q, Variante B). EINE Stelle für Einstellungen und Hinweis auf dem eigenen Profil; reine Funktion, ohne Datenbank.
// Es wird KEIN Alter gespeichert: wer die Sichtbarkeit einschaltet, bestätigt mit einem Häkchen, mindestens 18 zu sein (die Bestätigung wird nicht gespeichert).

/** Was Gäste bei einem gast-sichtbaren Profil sehen (Wahl im Willkommen, in den Einstellungen und im Hinweis; die Profilseite zeigt Gästen genau das, Test: tests/unit/spieler-profil-gast.test.ts). */
export const GAST_SICHT_TEXT = "Name, Profilbild, Stadt, Position, Statistik (Spiele, Siege, Unentschieden, Niederlagen, Tore, Rang in der Stadt), Spielstärke (Elo), Abzeichen (auch das Profi-Kennzeichen) und Teams";

/** Wer sich wieder in die Spieler- und Ranglisten aufnehmen lässt, bestätigt "mindestens 18" (das Alter steht nirgends in der Datenbank; Nutzerentscheid 2026-12-04). */
export const RANG_ALTER_FEHLER = "Zum Einschalten von \"In Ranglisten anzeigen\" bestätige bitte, dass du mindestens 18 bist.";
export const GAST_FEHLER_OEFFENTLICH = "Für Gäste sichtbar geht nur, wenn dein Profil auch für angemeldete Mitglieder sichtbar ist.";
export const GAST_FEHLER_18 = "Bitte bestätige mit dem Häkchen, dass du mindestens 18 Jahre alt bist.";

export type GastWahl = "ja" | "nein" | null;

/** Text aus dem Formular: "ja", "nein"; alles andere (leer, fremd) = keine Änderung. */
export const gastWahlAus = (v: string | null | undefined): GastWahl => (v === "ja" ? "ja" : v === "nein" ? "nein" : null);

/**
 * Ergebnis einer Änderung: `gast` ist der neue Zustand, `entschieden` der Zeitpunkt der ERSTEN ausdrücklichen Wahl (nur gesetzt, wenn bisher keiner da war). Wirft den Fehlertext (DomainError im Aufrufer),
 * wenn das Einschalten nicht erlaubt ist.
 */
export function entscheideGastProfil(input: {
  vorherGast: boolean;
  vorherEntschieden: boolean;
  wahl: GastWahl;
  profilePublic: boolean;
  ueber18: boolean;
  jetzt?: Date;
}): { gast: boolean; entschieden: Date | null } | { fehler: string } {
  const { wahl } = input;
  if (wahl === "ja" && !input.profilePublic) return { fehler: GAST_FEHLER_OEFFENTLICH };
  if (wahl === "ja" && !input.vorherGast && !input.ueber18) return { fehler: GAST_FEHLER_18 };
  // wer das Profil für Mitglieder ausschaltet, ist auch für Gäste nicht mehr sichtbar (die Datenbank erlaubt es nicht anders)
  const gast = input.profilePublic && (wahl === "ja" ? true : wahl === "nein" ? false : input.vorherGast);
  return { gast, entschieden: wahl !== null && !input.vorherEntschieden ? (input.jetzt ?? new Date()) : null };
}
