// Sicherer Auszeichner für die Hilfe-Texte (docs/ux/hilfe-de-en.md, Option B): zwei Auszeichnungen, keine HTML-Ausgabe.
//   **fett**             -> { art: "fett", text }
//   [Linktext](/pfad)    -> { art: "link", text, href }   nur interne Pfade (beginnen mit "/" und nicht mit "//"), kein Schema, kein "mailto:"
// Alles andere ist reiner Text. Die Oberfläche setzt die Teile in React-Elemente um (kein dangerouslySetInnerHTML); die Teile sind reine Daten und damit testbar.
export type Teil = { art: "text"; text: string } | { art: "fett"; text: string } | { art: "link"; text: string; href: string };

const MUSTER = /\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;

/** Nur ein interner Pfad ist als Linkziel erlaubt: "/kontakt", "/halle/anfragen#x". Nicht erlaubt: "//host", "http:", "javascript:", "mailto:". */
export const istInternerPfad = (href: string): boolean => /^\/(?!\/)[A-Za-z0-9\-_/#?=&.%]*$/.test(href);

export function auszeichnen(text: string): Teil[] {
  const teile: Teil[] = [];
  let letzter = 0;
  for (const m of text.matchAll(MUSTER)) {
    const start = m.index ?? 0;
    if (start > letzter) teile.push({ art: "text", text: text.slice(letzter, start) });
    if (m[1] !== undefined) teile.push({ art: "fett", text: m[1] });
    else if (istInternerPfad(m[3])) teile.push({ art: "link", text: m[2], href: m[3] });
    else teile.push({ art: "text", text: m[2] }); // unerlaubtes Ziel: nur der Text bleibt, nie ein Link
    letzter = start + m[0].length;
  }
  if (letzter < text.length) teile.push({ art: "text", text: text.slice(letzter) });
  return teile;
}

/** Setzt {name}-Platzhalter ein; ein unbekannter Platzhalter bleibt stehen (der Test über beide Sprachen findet ihn). */
export function fuelle(text: string, werte: Record<string, string>): string {
  return text.replace(/\{([A-Za-z0-9]+)\}/g, (voll, name: string) => (name in werte ? werte[name] : voll));
}

/** Alle Linkziele eines Textes (für den Paritätstest zwischen den Sprachen). */
export const linkZiele = (text: string): string[] => auszeichnen(text).flatMap((t) => (t.art === "link" ? [t.href] : []));
export const fettAnzahl = (text: string): number => auszeichnen(text).filter((t) => t.art === "fett").length;
