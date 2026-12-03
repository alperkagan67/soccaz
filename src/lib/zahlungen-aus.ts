// Modus "Zahlungen AUS" (Go-live, Turnier 12.12.; Entscheid t2q 2026-11-24): In Produktion läuft der Schalter payments_enabled AUS, das Geld regelt der Veranstalter AUSSERHALB von Socaz. Dann zeigt keine Seite
// Bezahlen, Zahlungs-Ampel, Preis pro Spieler, Karte, Abbuchung oder den Kasten "So läuft es ab"; stattdessen steht EIN Hinweissatz. Diese Datei ist die zentrale Quelle für den Satz und für die Wortliste,
// gegen die die Zustand-Matrix-Tests (Zahlungen AUS/AN × Preis 0/>0) die gerenderten Seiten und Textquellen prüfen. Reine Konstanten und Funktionen ohne Datenbank; der Schalter selbst: src/server/zahlungen-aus.ts.

/** Hinweis statt jeder Zahlungsinformation (ENTWURF, keine Rechtsaussage; Wortlaut nach Rechtsprüfung). */
export const ZAHLUNGEN_AUS_HINWEIS = "Die Teilnahmegebühr regelt der Veranstalter außerhalb von Socaz.";
/** Prüfbare Tatsache bei Zahlungen AUS (beide Schalter aus): steht in der Datenschutzerklärung; der Smoke (--go-live) erkennt daran, dass die Produktion im Modus AUS läuft. Zählt nicht als Zahlungswort. */
export const ZAHLUNGEN_AUS_TATSACHE = "In Socaz werden derzeit keine Zahlungen abgewickelt.";
/** Wortlaut aus der Nutzer-Freigabe (t2q): der Listenpunkt in der Datenschutzerklärung und der Text von AGB 3 bei Zahlungen AUS. NICHT umformulieren; Wortscan nimmt genau diese Sätze aus. */
export const ZAHLUNGEN_AUS_DATENSCHUTZ_PUNKT = "Zahlungen: In Socaz werden derzeit keine Zahlungen abgewickelt.";
export const ZAHLUNGEN_AUS_AGB_TEXT = "Die Nutzung von Socaz ist kostenlos. Eine Teilnahmegebühr für ein Turnier vereinbaren Veranstalter und Teams direkt miteinander, außerhalb von Socaz. Socaz ist an dieser Vereinbarung und Zahlung nicht beteiligt.";

/**
 * Wörter, die im Modus "Zahlungen AUS" in sichtbaren Texten der Turnier-Nutzer NICHT vorkommen dürfen (Wortscan der Matrix-Tests). Bewusst Wortstämme, groß-/kleinschreibungsunabhängig.
 * "Teilnahmegebühr" (der Hinweissatz) ist erlaubt, "Hallenkosten", "Preis", "Karte", "Ampel", "bezahl", "abgebucht", "Abbuchung" und "So läuft es ab" nicht.
 */
export const ZAHLUNGSWORTE: readonly RegExp[] = [
  /\bampel\b/i,
  /\bso läuft es ab\b/i,
  /preis pro spieler/i,
  /hallenkosten/i,
  /\bkarten?\b/i, // Zahlungskarte; wo die Spielbericht-Karte gemeint ist (Seiten der Spiele), prüft der Test die Seite gezielt
  /abbuchung|abgebucht|abbuch/i,
  /bezahl/i,
  /zahlungspflicht/i,
  /\bpreis\b/i,
  /zahlung(?!en aus)/i,
  /\d\s*(€|eur)/i,
  /treuhand/i,
  /\banteil übernehmen\b/i,
  /\beintritt/i, // "Eintritt pro Spieler", "Eintrittsgeld" (nicht "Beitritt"/"Wiedereintritt")
];

// Fußball-Karten sind keine Zahlungskarten (Hilfe: "Tore und Karten erfassen", Spielbericht: "Gelbe Karte"): vor dem Scan herausgenommen
const FUSSBALL_KARTEN = /\b(?:gelbe[nr]?|rote[nr]?)\s+karten?\b|\btore und karten\b/gi;

/** Welche verbotenen Zahlungswörter stehen im Text? (Leere Liste = sauber; der Hinweissatz und Fußball-Karten zählen nicht.) */
export function zahlungsWorte(text: string): string[] {
  const ohneHinweis = text.split(ZAHLUNGEN_AUS_HINWEIS).join(" ").split(ZAHLUNGEN_AUS_AGB_TEXT).join(" ").split(ZAHLUNGEN_AUS_DATENSCHUTZ_PUNKT).join(" ").split(ZAHLUNGEN_AUS_TATSACHE).join(" ").replace(FUSSBALL_KARTEN, " ");
  return ZAHLUNGSWORTE.filter((re) => re.test(ohneHinweis)).map((re) => re.source);
}

/** Kartenhinweis beim Beitreten ausblenden? Nur bei Zahlungen AUS UND Spiel ausserhalb des Kartenmodells: ein abrechnungsgebundenes Spiel (wallet.ts cardModeActive) braucht trotz AUS eine Karte. */
export const kartenhinweisAus = (aus: boolean, cardOn: boolean): boolean => aus && !cardOn;
