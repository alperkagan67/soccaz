/**
 * Suche in der Städteliste (Combobox im Willkommen, Look): ohne Unterschied bei Groß- und Kleinschreibung und bei Umlauten („Koeln“ und „Koln“ finden „Köln“, „Muenster“ findet „Münster“).
 * Reine Funktionen ohne Seiteneffekt; die Liste (`CITIES`) bleibt die einzige Quelle, gespeichert wird nur ein Eintrag daraus.
 */

/** Zwei Schreibweisen je Text: ohne Zeichenzusätze (ö wird o) und mit Umschrift (ö wird oe, ß wird ss), beide kleingeschrieben. */
function formen(text: string): [string, string] {
  const klein = text.trim().toLowerCase();
  const ohneZusatz = klein.normalize("NFD").replace(/\p{M}/gu, "").replace(/ß/g, "ss");
  const umschrift = klein.replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").normalize("NFD").replace(/\p{M}/gu, "");
  return [ohneZusatz, umschrift];
}

/** „wortanfang“: die Eingabe beginnt ein WORT der Stadt („Ruhr“ findet „Mülheim an der Ruhr“); kein Treffer mitten im Wort und keiner durch die Umschrift („es“ findet nicht „Düsseldorf“ über „duesseldorf“). */
const passt = (stadt: string, anfrage: string, wie: "anfang" | "wortanfang" | "gleich"): boolean => {
  const [a, b] = formen(anfrage);
  const woerter = (f: string) => f.split(/[\s(),-]+/).filter(Boolean);
  return formen(stadt).some((f) => (wie === "gleich" ? f === a || f === b : wie === "anfang" ? f.startsWith(a) || f.startsWith(b) : woerter(f).some((w) => w.startsWith(a) || w.startsWith(b))));
};

/** Treffer für die Eingabe: Städte, die mit der Eingabe BEGINNEN, vor denen, in denen ein späteres WORT damit beginnt; leere Eingabe = die ganze Liste in Listenreihenfolge. */
export function sucheStaedte(eingabe: string, staedte: readonly string[]): string[] {
  if (eingabe.trim() === "") return [...staedte];
  const anfang = staedte.filter((s) => passt(s, eingabe, "anfang"));
  const teil = staedte.filter((s) => !anfang.includes(s) && passt(s, eingabe, "wortanfang"));
  return [...anfang, ...teil];
}

/** Die Stadt, die genau der Eingabe entspricht (ohne Unterschied bei Groß-/Kleinschreibung und Umlauten), sonst undefined. Nie ein Freitext: es kommt nur ein Listeneintrag zurück. */
export function genauerTreffer(eingabe: string, staedte: readonly string[]): string | undefined {
  if (eingabe.trim() === "") return undefined;
  return staedte.find((s) => passt(s, eingabe, "gleich"));
}
