const BUCHST = "A-Za-zÄÖÜäöüß";

// Zeichenketten mit großen Buchstaben, die kein Anzeigetext sind (Zeitzone)
const ERLAUBTE_LITERALE: string[] = ["Europe/Berlin"];

/**
 * Fester Text in einer Quelle (Wächter für die Sprachseiten):
 * (1) Text zwischen Tags, auch gemischt mit {Ausdrücken} ("Gegner {m.city} gefunden");
 * (2) Zeichenketten mit großem Wort oder Umlaut (auch in {"…"} und {x ? "…" : …});
 * (3) Textattribute.
 */
export function festerText(quelltext: string): string[] {
  const s = quelltext
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "")
    .replace(/^import .*$/gm, "");
  const funde: string[] = [];
  for (const m of s.matchAll(/(?<![=-])>((?:[^<>{}]|\{[^<>{}]*\})*)</g)) {
    const text = m[1].replace(/\{[^<>{}]*\}/g, "").replace(/\bElo\b/g, "").trim(); // "Elo" ist in beiden Sprachen derselbe Name
    if (new RegExp(`[${BUCHST}]{3,}`).test(text) && !text.startsWith(")") && !text.includes("&&")) funde.push(`Text: ${text}`);
  }
  for (const m of s.matchAll(/"([^"\n]*)"|'([^'\n]*)'/g)) {
    const lit = m[1] ?? m[2] ?? "";
    if (/^[a-z][A-Za-z0-9_.-]*$/.test(lit)) continue; // Schlüssel, Namen und Kennungen (page.x.y, durationMin, waiting)
    if (/[A-ZÄÖÜ][a-zäöüß]{2,}|[äöüß]/.test(lit) && !ERLAUBTE_LITERALE.includes(lit)) funde.push(`Literal: ${lit}`);
  }
  for (const m of s.matchAll(/\b(?:aria-label|placeholder|label|title|submit)="([^"{}]*[A-Za-zÄÖÜäöüß]{3,}[^"{}]*)"/g)) funde.push(`Attribut: ${m[1]}`);
  return funde;
}
