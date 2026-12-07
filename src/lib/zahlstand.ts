// Zahlstand ungeklärt (Admin): Texte der Liste und die Ergebnisse eines Abgleichs mit dem Anbieter.

/** booked: Zahlung gefunden und verbucht. open: gefunden, nicht bezahlt. go: kein Versuch, der noch zählt. skip: Anbieter arbeitet noch. unknown: nicht abfragbar. abweichung: Erfolg gefunden, aber nicht zuordenbar. */
export type Abgleich = "booked" | "open" | "go" | "skip" | "unknown" | "abweichung";

export const ABGLEICH_TEXT: Record<Abgleich, string> = {
  booked: "Zahlung gefunden und verbucht.",
  open: "Nicht bezahlt: Der Versuch beim Anbieter ist offen oder abgelehnt.",
  go: "Nicht bezahlt: Es wurde noch keine Zahlung versucht.",
  skip: "Der Anbieter bearbeitet die Zahlung noch.",
  unknown: "Der Anbieter war wieder nicht abfragbar.",
  abweichung: "Der Anbieter meldet eine Zahlung, sie ließ sich aber nicht verbuchen. Bitte beim Anbieter prüfen.",
};

/** Beim Anbieter nachgesehen und nichts Bezahltes gefunden. */
export const nichtBezahlt = (ergebnis: Abgleich | undefined) => ergebnis === "go" || ergebnis === "open";

/** Ab dem Anstoß und nicht bezahlt: nichts mehr zu klären, der Admin entscheidet. */
export const istGeklaert = (startsAt: Date | null, now: Date, ergebnis: Abgleich | undefined) => startsAt !== null && startsAt.getTime() <= now.getTime() && nichtBezahlt(ergebnis);

/** Meldung nach dem Knopf. `offen`: der Eintrag steht danach noch in der Liste. Unbekannte Werte (Adresszeile) ergeben null. */
export function abgleichMeldung(name: string, ergebnis: string, offen: boolean): string | null {
  if (ergebnis === "booked") return `${name}: bezahlt – die Zahlung ist verbucht.`;
  if (ergebnis === "go" || ergebnis === "open") return offen ? `${name}: nicht bezahlt – bitte entscheide unten.` : `${name}: nicht bezahlt – das System kümmert sich wieder selbst und sagt zum Fristende ab, wenn bis dahin nicht gezahlt ist.`;
  if (ergebnis === "unknown" || ergebnis === "skip") return `${name}: weiter unbekannt – der Zahlungsdienst gibt noch keine sichere Antwort.`;
  return ergebnis === "abweichung" ? `${name}: ${ABGLEICH_TEXT.abweichung}` : null;
}

export function zahlstandHinweis(startsAt: Date | null, now: Date, ergebnis?: Abgleich, entity: "match" | "tournament" = "match"): string {
  const vorAnstoss = !startsAt || startsAt.getTime() > now.getTime();
  if (!vorAnstoss && nichtBezahlt(ergebnis)) return "Stand geklärt: nicht bezahlt – Admin entscheidet.";
  return vorAnstoss
    ? "Das System fragt weiter automatisch nach. Solange der Stand unbekannt ist, wird nichts abgesagt oder erstattet."
    : "Wird nicht mehr automatisch geprüft. Bitte den Zahlstand erneut abfragen oder im " + (entity === "match" ? "Spiel" : "Turnier") + " entscheiden.";
}
