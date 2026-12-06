// Reine Logik des Bausteins `Assistent` (Vertrag 013 Version 3, Abschnitt 4, AC-25/26): Schritt-für-Schritt-Abläufe auf derselben URL.
// Keine React-Abhängigkeit, damit sie ohne DOM testbar ist (tests/unit/assistent.test.ts). Die Eingaben bleiben nur im Arbeitsspeicher der Seite (nichts im Browser-Speicher, nie auf dem Server).

export type Werte = Readonly<Record<string, string>>;
/** Fehlertext je Feldname (Name = `name` des Eingabefeldes), wie `ActionState.fieldErrors`. */
export type Fehler = Readonly<Record<string, string>>;

/** Was die Logik von einem Schritt wissen muss (die Oberfläche steht in der Komponente). */
export type SchrittInfo = {
  id: string;
  /** Namen der Felder dieses Schritts: Serverfehler werden über sie dem Schritt zugeordnet. */
  felder: readonly string[];
};

export type Zustand = { schritt: number; werte: Werte; fehler: Fehler };

export const startZustand = (werte: Werte = {}): Zustand => ({ schritt: 0, werte, fehler: {} });

/** Setzt einen Wert; der Fehler dieses Feldes verschwindet, sobald der Nutzer es ändert. */
export function setzeWert(z: Zustand, name: string, wert: string): Zustand {
  const { [name]: _entfernt, ...rest } = z.fehler;
  void _entfernt;
  return { ...z, werte: { ...z.werte, [name]: wert }, fehler: rest };
}

export const istLetzterSchritt = (z: Zustand, anzahl: number): boolean => z.schritt >= anzahl - 1;

/** Weiter: nur ohne Fehler im aktuellen Schritt. Mit Fehlern bleibt der Schritt stehen und die Fehler werden gezeigt. */
export function weiter(z: Zustand, anzahl: number, fehler: Fehler): Zustand {
  if (Object.keys(fehler).length > 0) return { ...z, fehler };
  return { ...z, schritt: Math.min(z.schritt + 1, Math.max(anzahl - 1, 0)), fehler: {} };
}

/** Zurück braucht keine Prüfung; die Eingaben bleiben erhalten. */
export function zurueck(z: Zustand): Zustand {
  return { ...z, schritt: Math.max(z.schritt - 1, 0), fehler: {} };
}

/** Zurück zu einem früheren Schritt (z. B. „Ändern“ in der Zusammenfassung); nie nach vorn, die Eingaben bleiben erhalten. */
export function springeZurueckZu(z: Zustand, index: number): Zustand {
  if (!Number.isInteger(index) || index < 0 || index >= z.schritt) return z;
  return { ...z, schritt: index, fehler: {} };
}

/** Der Schritt, den ein Eintrag im Browser-Verlauf meint; fremde oder kaputte Einträge ergeben null. */
export function schrittAusVerlauf(state: unknown, id: string, anzahl: number): number | null {
  const a = (state as { assistent?: { id?: unknown; schritt?: unknown } } | null | undefined)?.assistent;
  if (!a || a.id !== id || typeof a.schritt !== "number" || !Number.isInteger(a.schritt)) return null;
  return Math.min(Math.max(a.schritt, 0), Math.max(anzahl - 1, 0));
}

/**
 * Serverfehler am Ende (Feldfehler aus `ActionState`): springt zum ersten Schritt, der ein betroffenes Feld enthält, und zeigt dort die Fehler.
 * Gehört kein Fehler zu einem Schritt, bleibt der aktuelle Schritt (der allgemeine Fehlertext steht dann in der Oberfläche).
 */
export function springeZuFehler(z: Zustand, schritte: readonly SchrittInfo[], fehler: Fehler): Zustand {
  const namen = Object.keys(fehler);
  const index = schritte.findIndex((s) => s.felder.some((f) => namen.includes(f)));
  return { ...z, schritt: index >= 0 ? index : z.schritt, fehler };
}

/** Fortschritt für „Schritt 2 von 5“ (n zählt ab 1). */
export const fortschritt = (z: Zustand, anzahl: number): { n: number; m: number } => ({ n: Math.min(z.schritt + 1, anzahl), m: anzahl });

/** Schritt-Zustand je Eintrag der Fortschrittsliste. */
export type SchrittStatus = "erledigt" | "aktuell" | "offen";
export const schrittStatus = (z: Zustand, index: number): SchrittStatus => (index < z.schritt ? "erledigt" : index === z.schritt ? "aktuell" : "offen");
