import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Next hält beim Seitenwechsel die vorige Seite versteckt im Dokument (Activity): auf jeder Ebene bekommt ihr oberstes Element `display: none`; nur wenn auch der Look-Abschnitt
// selbst wechselt, trägt er zusätzlich `data-look-ende` (bleibt das Layout stehen, z. B. /teams/x nach /teams, gibt es dieses Zeichen nicht).
// Jede `:has`-Prüfung an einem Element, das mehrere Seiten umfasst (html, body, main, header, nav, .look), darf darum nur Sichtbares treffen: weder selbst noch über einen Vorfahren versteckt.
const SICHTBAR = ':not([style*="display: none"]):not([style*="display: none"] *)';
const LOOK = "[data-look]:not([data-look-ende])";
const ohneKommentare = (datei: string) => readFileSync(datei, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

/** Teilt an Kommas auf oberster Klammerebene (`:has(a, b)`). */
function liste(text: string): string[] {
  const teile = [""];
  let tiefe = 0;
  for (const z of text) {
    tiefe += z === "(" ? 1 : z === ")" ? -1 : 0;
    if (z === "," && tiefe === 0) teile.push("");
    else teile[teile.length - 1] += z;
  }
  return teile.map((t) => t.trim());
}

/** Argumente der `:has(…)`, deren Träger mehrere Seiten umfasst (auch mit weiteren Zusätzen davor, z. B. `body:has(x):has(y)`). */
function seitenuebergreifend(stil: string): string[] {
  const treffer: string[] = [];
  const traeger = /(^|[\s>+~,{}])(html|body|main|header|nav|\.look)(\[[^\]]*\]|\.[\w-]+|:[\w-]+(\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\))?)*$/;
  for (let i = stil.indexOf(":has("); i >= 0; i = stil.indexOf(":has(", i + 1)) {
    if (!traeger.test(stil.slice(Math.max(0, i - 600), i))) continue;
    let tiefe = 1;
    let j = i + 5;
    for (; j < stil.length && tiefe > 0; j++) tiefe += stil[j] === "(" ? 1 : stil[j] === ")" ? -1 : 0;
    treffer.push(...liste(stil.slice(i + 5, j - 1)));
  }
  return treffer;
}

/** Erlaubt sind nur Prüfungen am (immer sichtbaren) Kopf und solche, die ausschließlich Sichtbares treffen. */
const verstoesse = (stil: string) => seitenuebergreifend(stil).filter((a) => !a.startsWith("header ") && !a.endsWith(SICHTBAR));

describe("Wächter: Seitenregeln wirken nicht aus versteckt gehaltenen Seiten", () => {
  it("erkennt die Lücke in jeder Schreibweise", () => {
    for (const schlecht of [
      `body:has(${LOOK} [data-liste]) nav a { }`,
      `body:has(${LOOK}:not([style*="display: none"])) { }`, // nur selbst geprüft, Vorfahr nicht
      `body:has(${LOOK}${SICHTBAR}):has([data-teamseite]) header a { }`,
      `body:has(${LOOK}${SICHTBAR}) main:has([data-turnierseite]) { }`,
      `body:has(${LOOK} [data-a]${SICHTBAR}, [data-b]) a { }`,
      "html:has([data-fehlerseite]) aside { }",
      "main:has([data-teamseite]) { }",
      `.x { }\n.look:has(.btn-primary) a { }`,
    ])
      expect(verstoesse(schlecht), schlecht).toHaveLength(1);
    for (const gut of [
      `body:has(${LOOK} [data-liste]${SICHTBAR}):has(header a[href^="/anmelden"]) nav a { }`,
      `body:has(${LOOK}${SICHTBAR}) main:has(${LOOK} [data-teamseite]${SICHTBAR}) { }`,
      ".look [data-lobbyseite]:has(.lk-btn-haupt) .btn-primary { }", // innerhalb einer Seite
    ])
      expect(verstoesse(gut), gut).toEqual([]);
  });

  it.each(["src/components/look/look.css", "src/app/globals.css"])("%s", (datei) => {
    expect(verstoesse(ohneKommentare(datei))).toEqual([]);
  });

  it("look.css: die Prüfungen an body hängen am Look-Abschnitt", () => {
    const args = seitenuebergreifend(ohneKommentare("src/components/look/look.css"));
    expect(args.length).toBeGreaterThan(25);
    expect(args.filter((a) => !a.startsWith("header ") && !a.startsWith(LOOK))).toEqual([]);
  });
});
