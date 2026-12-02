import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Paket 1 Fundament des neuen Looks: Haut für Kopf, Navigation und Fußzeile über den Marker, ohne die gemeinsamen Dateien anzufassen.
const root = path.resolve(__dirname, "../..");
const lesen = (p: string) => readFileSync(path.join(root, p), "utf8").replace(/\r\n/g, "\n");
const css = lesen("src/components/look/look.css");
const globals = lesen("src/app/globals.css");
const nurRegeln = css.replace(/\/\*[\s\S]*?\*\//g, "");

/** Variablen eines CSS-Blocks als Name → Wert. */
function variablen(block: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of block.matchAll(/(--[a-z0-9-]+):\s*([^;]+);/g)) out[m[1]] = m[2].trim();
  return out;
}
const haut = variablen(nurRegeln.slice(nurRegeln.indexOf("{"), nurRegeln.indexOf("}")));
const dunkel = variablen(globals.slice(globals.indexOf(":root {"), globals.indexOf("@media (prefers-color-scheme: light)")));

function luminanz(hex: string): number {
  const k = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * k[0] + 0.7152 * k[1] + 0.0722 * k[2];
}
const kontrast = (a: string, b: string) => {
  const [x, y] = [luminanz(a), luminanz(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

describe("Look-Fundament: die Haut hat genau die dunklen Werte der App", () => {
  it("jede Variable der Haut gleicht dem dunklen Wert in globals.css (kein Auseinanderlaufen)", () => {
    const namen = Object.keys(haut).filter((n) => n !== "color-scheme");
    expect(namen.length).toBeGreaterThan(20);
    for (const n of namen) expect(haut[n], n).toBe(dunkel[n]);
  });
  it("sie deckt alle Farben ab, die die helle Systemeinstellung überschreibt (sonst bliebe ein Rest hell)", () => {
    const hell = variablen(globals.slice(globals.indexOf("@media (prefers-color-scheme: light)"), globals.indexOf(".hero-scrim")));
    for (const n of Object.keys(hell)) expect(haut, `${n} fehlt in der Haut`).toHaveProperty(n);
  });
  it("color-scheme dark, damit auch Browserfelder und Bildlaufleisten dunkel sind", () => {
    expect(nurRegeln).toMatch(/color-scheme:\s*dark/);
  });
});

describe("Look-Fundament: Kontrast der Haut (AC-27)", () => {
  it("Text auf Grund und Fläche: Tinte ab 7:1, gedämpfte Schrift ab 4,5:1", () => {
    for (const grund of ["--bg", "--panel", "--panel-2"]) {
      expect(kontrast(haut["--ink"], haut[grund]), `ink auf ${grund}`).toBeGreaterThanOrEqual(7);
      expect(kontrast(haut["--muted"], haut[grund]), `muted auf ${grund}`).toBeGreaterThanOrEqual(4.5);
    }
  });
  it("Hauptknopf: Schrift auf Orange ab 4,5:1; Orange als Schrift auf Grund ab 4,5:1; Rand der Bedienelemente ab 3:1; Fokus ab 3:1", () => {
    expect(kontrast(haut["--accent-ink"], haut["--accent"])).toBeGreaterThanOrEqual(4.5);
    expect(kontrast(haut["--accent-fg"], haut["--bg"])).toBeGreaterThanOrEqual(4.5);
    expect(kontrast(haut["--control-line"], haut["--bg"])).toBeGreaterThanOrEqual(3);
    expect(kontrast(haut["--focus"], haut["--bg"])).toBeGreaterThanOrEqual(3);
  });
  it("Status-Farben auf dem Grund ab 4,5:1", () => {
    for (const n of ["--ok", "--warn", "--danger", "--info"]) expect(kontrast(haut[n], haut["--bg"]), n).toBeGreaterThanOrEqual(4.5);
  });
});

describe("Look-Fundament: Druck", () => {
  const druckGlobal = variablen(globals.slice(globals.indexOf("@media print"), globals.indexOf("}", globals.indexOf("color-scheme: light", globals.indexOf("@media print")))));
  const druckLook = variablen(css.slice(css.indexOf("@media print"), css.indexOf("}", css.indexOf("color-scheme: light", css.indexOf("@media print")))));
  it("beim Drucken gelten dieselben weißen Werte wie in globals.css (die Haut überstimmt sie nicht)", () => {
    expect(Object.keys(druckLook).length).toBeGreaterThan(5);
    for (const n of Object.keys(druckLook)) expect(druckLook[n], n).toBe(druckGlobal[n]);
  });
  it("der feste Verlauf der Hülle entfällt im Druck", () => {
    expect(css).toMatch(/@media print[\s\S]*\.look::before\s*\{\s*display:\s*none;/);
  });
});

describe("Look-Fundament: nur der Look-Bereich ist betroffen", () => {
  // @media und @layer (die Ebene der Hilfsklassen, damit die Tippflächen-Regel eine wichtige Klasse wie !min-h-9 überstimmt) sind nur Hüllen um Regeln; geprüft werden die Selektoren darin
  const flach = nurRegeln.replace(/@(media|layer)[^{]*\{/g, "").replace(/\{[^{}]*\}/g, "{}");
  const selektoren = flach.split("{}").map((s) => s.replace(/[{}]/g, "").trim()).filter(Boolean).flatMap((s) => s.split(",").map((x) => x.trim()));
  it("jeder Selektor steht unter .look, .lk-… oder dem Marker (body:has([data-look]…), body[data-look-an])", () => {
    const fremd = selektoren.filter((s) => !/^(\.look|\.lk-|body:has\(\[data-look\]|body\[data-look-an\])/.test(s));
    expect(fremd).toEqual([]);
  });
  it("kein Selektor trifft :root, html oder die globalen Klassen allein", () => {
    expect(selektoren.filter((s) => /^(:root|html|\.card|\.btn|\.field)\b/.test(s))).toEqual([]);
  });
  it("die Haut wirkt nur, solange ein Abschnitt ohne Ende-Zeichen im Dokument steht", () => {
    expect(nurRegeln).toContain(':not([data-look-ende]):not([style*="display: none"])');
    expect(lesen("src/components/look/LookSeite.tsx")).toContain('setAttribute("data-look-ende", "")');
  });
  it("Bewegung nur in @media (prefers-reduced-motion: no-preference) und nur als Übergang von transform und Farben (keine Animation, keine Keyframes)", () => {
    // Blöcke „no-preference“ (auch zusammen mit hover) herauslösen: Klammern zählen
    let rest = nurRegeln;
    const bloecke: string[] = [];
    for (let i = rest.search(/@media[^{]*prefers-reduced-motion: no-preference[^{]*\{/); i >= 0; i = rest.search(/@media[^{]*prefers-reduced-motion: no-preference[^{]*\{/)) {
      let tiefe = 0;
      let j = rest.indexOf("{", i);
      for (; j < rest.length; j++) {
        if (rest[j] === "{") tiefe++;
        if (rest[j] === "}" && --tiefe === 0) break;
      }
      bloecke.push(rest.slice(i, j + 1));
      rest = rest.slice(0, i) + rest.slice(j + 1);
    }
    expect(rest, "außerhalb von no-preference keine Bewegung").not.toMatch(/animation|@keyframes|transition/);
    const innen = bloecke.join("\n");
    expect(innen).not.toMatch(/animation|@keyframes/);
    for (const m of innen.matchAll(/transition:\s*([^;]+);/g)) {
      for (const teil of m[1].split(",")) expect(teil.trim().split(/\s+/)[0], teil).toMatch(/^(transform|opacity|border-color|background-color|color)$/);
    }
  });
  it("keine Anfrage nach außen", () => {
    expect(nurRegeln).not.toMatch(/@import|https?:\/\//);
  });
  it("die gemeinsamen Dateien sind nicht angefasst: kein Bezug zum Look in globals.css, layout.tsx, Header, BottomNav, Footer", () => {
    for (const f of ["src/app/globals.css", "src/app/layout.tsx", "src/components/Header.tsx", "src/components/BottomNav.tsx", "src/components/Footer.tsx"]) {
      expect(lesen(f), f).not.toMatch(/data-look|components\/look|look\.css/);
    }
  });
  it("Barlow kommt aus dem Repository (next/font/local), nichts von Google", () => {
    expect(lesen("src/app/app/turniere/neu/anzeige-font.ts")).toContain('from "next/font/local"');
    expect(lesen("src/components/look/LookSeite.tsx")).not.toMatch(/next\/font\/google|fonts\.(googleapis|gstatic)/);
  });
});
