import ts from "typescript";

/**
 * Wächter für die Sprachseiten: findet festen deutschen Anzeigetext in einer TSX-Quelle (Parser statt Regex, damit verschachtelte Klammern,
 * Template-Strings und gemischter Text nicht durchrutschen). Geprüft werden
 *  1. JsxText (jeder sichtbare Text zwischen Tags, auch gemischt mit {Ausdrücken}),
 *  2. alle Zeichenketten (StringLiteral, NoSubstitutionTemplateLiteral, TemplateHead/-Middle/-Tail) außerhalb von Importen und
 *     technischen Attributen (className, href, data-testid, key, ...): deutsches Wort = Großbuchstabe am Wortanfang, Umlaut/ß oder Wort aus der Liste,
 *  3. sichtbare Textattribute (aria-label, title, placeholder, alt, label, ...) mit Buchstaben als Zeichenkette.
 * Schlüssel (`page.x.y`), Namen und Kennungen kleingeschrieben ohne Wortlistentreffer bleiben erlaubt.
 */
const ERLAUBTE_LITERALE = new Set(["Europe/Berlin", "keine-berechtigung"]); // zweiter Eintrag: fester Adresswert (?hinweis=) aus session.ts, kein Anzeigetext
const ERLAUBTE_WOERTER = new Set(["Elo"]); // in beiden Sprachen derselbe Name
// Kleingeschriebene deutsche Wörter, die als Anzeigetext vorkommen könnten (Großbuchstaben und Umlaute erkennt die Regel ohnehin)
const WORTLISTE = new Set(["gegner", "gefunden", "spiel", "spiele", "halle", "hallen", "liste", "nicht", "und", "oder", "bis", "von", "mit", "egal", "alle", "keine", "noch", "euer", "eure", "dein", "deine", "suche", "zeitfenster", "uhrzeit", "dauer", "stadt", "turnier", "turniere", "anmelden", "abbrechen", "filtern", "verifiziert"]);
const TECHNISCHE_ATTRIBUTE = new Set(["classname", "href", "data-testid", "key", "id", "name", "htmlfor", "type", "value", "defaultvalue", "role", "target", "rel", "src", "action", "method", "autocomplete", "inputmode", "min", "max", "maxlength", "step", "pattern", "d", "viewbox", "fill", "stroke", "xmlns", "variant", "size"]);
const SICHTBARE_ATTRIBUTE = new Set(["aria-label", "aria-description", "title", "placeholder", "alt", "label", "submit", "successtext", "pendingtext"]);

const BUCHSTABEN = /[A-Za-zÄÖÜäöüß]{3,}/;

function deutschesWort(text: string): boolean {
  if (ERLAUBTE_LITERALE.has(text)) return false;
  if (/^[a-z]+(\.[A-Za-z0-9_]+)+$/.test(text)) return false; // Übersetzungsschlüssel (page.x.y)
  if (/^\/[\w/\-[\]?=&#.]*$/.test(text)) return false; // Pfad (/turniere, /anmelden?next=...)
  const woerter = text.split(/[^A-Za-zÄÖÜäöüß]+/).filter(Boolean).filter((w) => !ERLAUBTE_WOERTER.has(w));
  return woerter.some((w) => /^[A-ZÄÖÜ][a-zäöüß]{2,}/.test(w) || /[äöüß]/.test(w) || WORTLISTE.has(w.toLowerCase()));
}

function attributName(knoten: ts.Node): string | null {
  let p: ts.Node | undefined = knoten.parent;
  while (p) {
    if (ts.isJsxAttribute(p)) return p.name.getText().toLowerCase();
    if (ts.isJsxElement(p) || ts.isJsxSelfClosingElement(p) || ts.isJsxFragment(p)) return null;
    p = p.parent;
  }
  return null;
}

export function festerText(quelltext: string): string[] {
  const sf = ts.createSourceFile("seite.tsx", quelltext, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const funde: string[] = [];
  const pruefeZeichenkette = (knoten: ts.Node, text: string) => {
    const attr = attributName(knoten);
    if (attr && TECHNISCHE_ATTRIBUTE.has(attr)) return;
    if (attr && SICHTBARE_ATTRIBUTE.has(attr) && BUCHSTABEN.test(text) && ts.isJsxAttribute(knoten.parent)) {
      funde.push(`Attribut ${attr}: ${text}`); // direkter Zeichenketten-Wert eines sichtbaren Attributs
      return;
    }
    if (deutschesWort(text)) funde.push(`Literal: ${text}`);
  };
  const besuche = (knoten: ts.Node): void => {
    if (ts.isImportDeclaration(knoten)) return;
    if (ts.isJsxText(knoten)) {
      const text = knoten.text.replace(/\s+/g, " ").trim();
      if (BUCHSTABEN.test(text.replace(/\bElo\b/g, ""))) funde.push(`Text: ${text}`);
    } else if (ts.isStringLiteral(knoten) || ts.isNoSubstitutionTemplateLiteral(knoten)) {
      pruefeZeichenkette(knoten, knoten.text);
    } else if (ts.isTemplateHead(knoten) || ts.isTemplateMiddle(knoten) || ts.isTemplateTail(knoten)) {
      pruefeZeichenkette(knoten, knoten.text);
    }
    ts.forEachChild(knoten, besuche);
  };
  besuche(sf);
  return funde;
}
