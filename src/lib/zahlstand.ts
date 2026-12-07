// Zahlstand ungeklärt (Admin): Texte der Liste und die Ergebnisse eines Abgleichs mit dem Anbieter.

/** booked: Zahlung gefunden und verbucht. open: gefunden, nicht bezahlt. go: kein Versuch, der noch zählt. skip: Anbieter arbeitet noch. unknown: nicht abfragbar. abweichung: Erfolg gefunden, aber nicht zuordenbar. */
export type Abgleich = "booked" | "open" | "go" | "skip" | "unknown" | "abweichung";

export const ABGLEICH_TEXT: Record<Abgleich, string> = {
  booked: "Zahlung gefunden und verbucht.",
  open: "Nicht bezahlt: Der Versuch beim Anbieter ist offen oder abgelehnt.",
  go: "Nicht bezahlt: Beim Anbieter liegt kein Versuch vor.",
  skip: "Der Anbieter bearbeitet die Zahlung noch.",
  unknown: "Der Anbieter war wieder nicht abfragbar.",
  abweichung: "Der Anbieter meldet eine Zahlung, sie ließ sich aber nicht verbuchen. Bitte beim Anbieter prüfen.",
};

/** Beim Anbieter nachgesehen und nichts Bezahltes gefunden. */
export const nichtBezahlt = (ergebnis: Abgleich | undefined) => ergebnis === "go" || ergebnis === "open";

export function zahlstandHinweis(startsAt: Date | null, now: Date, ergebnis?: Abgleich): string {
  const vorAnstoss = !startsAt || startsAt.getTime() > now.getTime();
  if (!vorAnstoss && nichtBezahlt(ergebnis)) return "Stand geklärt: nicht bezahlt – Admin entscheidet.";
  return vorAnstoss
    ? "Das System fragt weiter automatisch nach. Solange der Stand unbekannt ist, wird nichts abgesagt oder erstattet."
    : "Wird nicht mehr automatisch geprüft. Bitte den Zahlstand erneut abfragen oder im Spiel bzw. Turnier entscheiden.";
}
