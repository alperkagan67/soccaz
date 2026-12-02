import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { contrast } from "@/lib/color";

// Look der Musterseite „Turnier anlegen“ (src/app/app/turniere/neu/assistent-look.css): Werte gleich DESIGN.md (Abschnitt „Musterseite: Rasengrün“), Kontrast gemessen (AC-27),
// nur die Musterseite betroffen (nichts außerhalb des Assistenten wird umgestellt), Bewegung nur mit transform/opacity und mit ruhiger Fassung, Tippflächen mindestens 44 px.
const root = process.cwd();
const css = readFileSync(path.join(root, "src/app/app/turniere/neu/assistent-look.css"), "utf8").replace(/\r\n/g, "\n");
const nurRegeln = css.replace(/\/\*[\s\S]*?\*\//g, "");
const design = readFileSync(path.join(root, "DESIGN.md"), "utf8").replace(/\r\n/g, "\n");

const wurzel = /\.assistent-look \{([\s\S]*?)\n\}/.exec(nurRegeln)![1];
const token = (name: string): string => new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`).exec(wurzel)?.[1] ?? "";
const dunkel = /^colors:\n([\s\S]*?)\ncolors-light:/m.exec(design)![1];
const ausDesign = (name: string): string => new RegExp(`^  ${name}: "(#[0-9a-fA-F]{6})"`, "m").exec(dunkel)?.[1] ?? "";
const rasengruen = design.slice(design.indexOf("## Musterseite „Turnier anlegen“: Rasengrün"));
const ausRasengruen = (name: string): string => new RegExp("\\| `" + name + "` \\| `(#[0-9a-fA-F]{6})`").exec(rasengruen)?.[1] ?? "";
/** Farbe aus einer Variablen der Form --name: rgba(r, g, b, a). */
const rgbaVar = (name: string): { rgb: [number, number, number]; a: number } => {
  const m = new RegExp("--" + name + ":\\s*rgba\\((\\d+), (\\d+), (\\d+), ([\\d.]+)\\)").exec(wurzel);
  if (!m) throw new Error(`Variable fehlt: ${name}`);
  return { rgb: [Number(m[1]), Number(m[2]), Number(m[3])], a: Number(m[4]) };
};

/** Farbe `rgb` mit Deckkraft `a` über der Grundfarbe `grund` (Hex), als Hex. */
function ueber(rgb: [number, number, number], a: number, grund: string): string {
  const g = [1, 3, 5].map((i) => parseInt(grund.slice(i, i + 2), 16));
  return `#${rgb.map((c, i) => Math.round(c * a + g[i] * (1 - a)).toString(16).padStart(2, "0")).join("")}`;
}

describe("Look der Musterseite: Werte", () => {
  it("die Farbrollen gleichen der Tabelle in DESIGN.md (Rasengrün)", () => {
    for (const n of ["bg", "panel", "panel-2", "line", "control-line", "ink", "muted", "rim", "accent", "accent-ink", "accent-text", "focus"]) {
      expect(token(n), n).not.toBe("");
      expect(token(n).toLowerCase(), n).toBe(ausRasengruen(n).toLowerCase());
    }
  });
  it("die Status-Töne gleichen dem Bestand (Frontmatter von DESIGN.md)", () => {
    for (const n of ["ok", "warn", "danger", "info"]) expect(token(n).toLowerCase(), n).toBe(ausDesign(n).toLowerCase());
  });
  it("der Ablauf ist immer dunkel (keine Hell-Werte, color-scheme: dark)", () => {
    expect(wurzel).toContain("color-scheme: dark");
    expect(nurRegeln).not.toMatch(/prefers-color-scheme/);
  });
});

describe("Look der Musterseite: Kontrast (AC-27), schlechteste Fläche zählt", () => {
  const bg = token("bg");
  const panel = token("panel");
  const ko = rgbaVar("ak-karte-oben");
  const ku = rgbaVar("ak-karte-unten");
  const go = rgbaVar("ak-gewaehlt-oben");
  const kartenOben = ueber(ko.rgb, ko.a, bg); // Verlauf der Karten und Kacheln, hellster Punkt (aus der CSS-Variable)
  const kartenUnten = ueber(ku.rgb, ku.a, bg);
  const gewaehltOben = ueber(go.rgb, go.a, bg);
  const glow = ueber([255, 106, 31], 0.3, gewaehltOben); // Leuchten oben in der gewählten Karte
  const flaechen = [bg, panel, token("panel-2"), kartenOben, kartenUnten];

  it("Tinte auf allen Flächen mindestens 7:1, gedämpfte Schrift mindestens 4,5:1", () => {
    for (const f of flaechen) {
      expect(contrast(token("ink"), f), `ink auf ${f}`).toBeGreaterThanOrEqual(7);
      expect(contrast(token("muted"), f), `muted auf ${f}`).toBeGreaterThanOrEqual(4.5);
    }
  });
  it("Schrift auf dem Hauptknopf (alle drei Stufen des Verlaufs) mindestens 4,5:1", () => {
    for (const f of ["#ff8d4d", "#ff6a1f", "#f05a0e"]) expect(contrast(token("accent-ink"), f), f).toBeGreaterThanOrEqual(4.5);
  });
  it("gesperrter Knopf: gedämpfte Schrift auf Fläche 2 mindestens 4,5:1", () => {
    expect(contrast(token("muted"), token("panel-2"))).toBeGreaterThanOrEqual(4.5);
  });
  it("Rand der Bedienelemente und Fokusring mindestens 3:1 gegen jede Fläche", () => {
    for (const f of flaechen) expect(contrast(token("control-line"), f), `control-line auf ${f}`).toBeGreaterThanOrEqual(3);
    for (const f of [...flaechen, gewaehltOben]) expect(contrast(token("focus"), f), `focus auf ${f}`).toBeGreaterThanOrEqual(3);
    // die gewählte Karte hat als Rand die Leuchtfarbe (nicht control-line)
    expect(contrast(token("accent"), gewaehltOben), "Orange als Rand der gewählten Karte").toBeGreaterThanOrEqual(3);
    expect(nurRegeln, "Fokusring mit Abstand: er liegt auf der Fläche, nicht auf dem Knopf").toMatch(/outline-offset: 3px/);
  });
  it("gewählte Karte: große Zahl (#ffc4a0, 56 px fett = große Schrift, 3:1) und Schrift auf dem Leuchten (4,5:1)", () => {
    expect(contrast("#ffc4a0", glow)).toBeGreaterThanOrEqual(3);
    expect(contrast(token("ink"), glow)).toBeGreaterThanOrEqual(4.5);
    expect(nurRegeln).toContain(".ak-karte.ak-an { --muted: #d3e3d9; }"); // in der gewählten Karte ist die gedämpfte Schrift heller
    expect(contrast("#d3e3d9", glow)).toBeGreaterThanOrEqual(4.5);
  });
  it("Orange als Schrift auf der Tönung (gewählte Uhrzeit) mindestens 4,5:1", () => {
    const toenung = ueber([255, 106, 31], 0.14, bg);
    expect(contrast(token("accent-text"), toenung)).toBeGreaterThanOrEqual(4.5);
  });
  it("Status: Warnung, Fehler und Hinweis lesbar auf der Fläche (Wort und Symbol stehen dabei)", () => {
    for (const n of ["warn", "danger", "info", "ok"]) for (const f of [bg, panel, token("panel-2")]) expect(contrast(token(n), f), `${n} auf ${f}`).toBeGreaterThanOrEqual(4.5);
  });
  it("Schalter und Fortschritt: Leuchtfarbe gegen die Schiene mindestens 3:1", () => {
    expect(contrast(token("accent"), ueber([255, 255, 255], 0.08, bg))).toBeGreaterThanOrEqual(3);
    expect(contrast("#ff6a1f", bg)).toBeGreaterThanOrEqual(3);
  });
});

describe("Look der Musterseite: nur die Musterseite ist betroffen", () => {
  // oberste Selektoren (ohne Inhalte von @keyframes und Eigenschaftsblöcke)
  const selektoren: string[] = [];
  const flach = nurRegeln.replace(/@keyframes[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, "");
  for (const m of flach.matchAll(/([^{}]+)\{[^{}]*\}/g)) {
    for (const s of m[1].replace(/@media[^{]*\{/g, "").split(",")) {
      const t = s.trim();
      if (t) selektoren.push(t);
    }
  }
  it("es gibt Regeln", () => expect(selektoren.length).toBeGreaterThan(40));
  it("jeder Selektor steht unter .assistent-look, .ak-… oder dem Marker des fokussierten Layouts", () => {
    const fremd = selektoren.filter((s) => !/^(\.assistent-look|\.ak-|body:has\(\[data-fokus-layout\]|body\[data-fokus-layout\])/.test(s));
    expect(fremd).toEqual([]);
  });
  it("kein Selektor trifft :root, html oder die Klassen der laufenden App (.btn, .card, .field, .label)", () => {
    for (const s of selektoren) expect(s, s).not.toMatch(/(^|[\s>+~])(:root|html|\.btn|\.card|\.field|\.label)(?![\w-])/);
  });
  it("das Ausblenden von Kopf, Fuß und Navigation hängt am Marker data-fokus-layout und nimmt die Elemente mit display: none aus Tab-Reihenfolge und Zugänglichkeitsbaum", () => {
    // nur solange ein Abschnitt OHNE data-fokus-ende im Dokument steht (Next hält die vorherige Seite versteckt: sonst bliebe die neue Seite leer)
    expect(nurRegeln).toMatch(/> header,[\s\S]*?> footer,[\s\S]*?> nav,[\s\S]*?\{ display: none; \}/);
    expect(nurRegeln).toContain(':not([data-fokus-ende]):not([style*="display: none"])'); // ein versteckt gehaltener alter Abschnitt zählt nicht
    expect(nurRegeln).not.toMatch(/visibility:\s*hidden/); // nichts nur optisch verstecken (Tab-Falle)
    expect(readFileSync(path.join(root, "src/components/ui/Assistent.tsx"), "utf8")).toContain('setAttribute("data-fokus-ende", "")');
  });
  it("globals.css der laufenden App bleibt unberührt: dort steht nichts vom Look", () => {
    const globals = readFileSync(path.join(root, "src/app/globals.css"), "utf8");
    expect(globals).not.toMatch(/assistent-look|\.ak-|data-fokus-layout/);
  });
});

describe("Look der Musterseite: Bewegung und Tippflächen", () => {
  it("Keyframes bewegen nur transform und opacity", () => {
    const blocks = [...nurRegeln.matchAll(/@keyframes [\w-]+ \{((?:[^{}]*\{[^{}]*\})*)\s*\}/g)];
    expect(blocks.length).toBeGreaterThanOrEqual(4);
    for (const b of blocks) for (const prop of b[1].matchAll(/([\w-]+):/g)) expect(["opacity", "transform"], b[0]).toContain(prop[1]);
  });
  it("Übergänge laufen nicht über Größe, Abstand, Schatten oder Filter", () => {
    for (const m of nurRegeln.matchAll(/transition:([^;]+);/g)) expect(m[1], m[0]).not.toMatch(/width|height|margin|padding|top|left|box-shadow|filter|all/);
  });
  it("die Bewegung steht in prefers-reduced-motion: no-preference; sonst gilt nur ein kurzes Einblenden (120 ms)", () => {
    expect(nurRegeln).toMatch(/@media \(prefers-reduced-motion: no-preference\)/);
    expect(nurRegeln).toMatch(/@media \(prefers-reduced-motion: reduce\)/);
    expect(nurRegeln).toMatch(/\.ak-buehne \{ animation: ak-blenden 120ms linear both; \}/);
    // außerhalb des no-preference-Blocks kommt kein Keyframe mit Bewegung zum Einsatz
    const ausserhalb = nurRegeln.replace(/@media \(prefers-reduced-motion: no-preference\) \{[\s\S]*?\n\}\n/, "");
    expect(ausserhalb).not.toMatch(/animation:\s*ak-(vor|zurueck|auf|glanz)/);
  });
  it("Hover wirkt nur, wo es einen Zeiger gibt (@media (hover: hover))", () => {
    expect(nurRegeln).toMatch(/@media \(hover: hover\)/);
    for (const m of nurRegeln.matchAll(/^\.ak-[\w-]+[^{\n]*:hover[^{]*\{/gm)) expect(m[0]).toBeTruthy();
  });
  it("Tippflächen: Knöpfe, Pillen, Karten, Abbrechen und Schalter mindestens 44 px (2,75 rem)", () => {
    const hoehe = (sel: string): number => {
      // Regel per Textsuche statt aus einem Selektor gebauten regulären Ausdruck (kein Escaping nötig)
      const start = nurRegeln.indexOf(`${sel} {`);
      const b = start < 0 ? "" : nurRegeln.slice(start, nurRegeln.indexOf("}", start));
      const v = /min-height:\s*([\d.]+)rem/.exec(b)?.[1];
      return v ? Number(v) * 16 : 0;
    };
    for (const s of [".ak-btn", ".ak-btn-klein", ".ak-pille", ".ak-karte", ".ak-abbrechen", ".ak-schalter", ".ak-stadtkarte"]) expect(hoehe(s), s).toBeGreaterThanOrEqual(44);
    expect(nurRegeln).toMatch(/\.ak-rund \{ min-width: 3\.25rem;/);
  });
  it("keine Schrift unter 12 px (0,75 rem)", () => {
    for (const m of nurRegeln.matchAll(/font-size:\s*([\d.]+)(rem|px)/g)) expect(m[2] === "rem" ? Number(m[1]) * 16 : Number(m[1]), m[0]).toBeGreaterThanOrEqual(12);
  });
  it("der Fokusring ist sichtbar (3 px, Farbe --focus) und wird nirgends entfernt", () => {
    expect(nurRegeln).toMatch(/\.assistent-look :focus-visible \{ outline: 3px solid var\(--focus\)/);
    // ohne Umriss nur die Eingabe (die Kachel zeigt den Fokus per :focus-within) und die Überschrift (nur programmatisch fokussiert)
    const ohne = [...nurRegeln.matchAll(/([^{}]+)\{[^{}]*outline:\s*none[^{}]*\}/g)].map((m) => m[1].trim());
    expect(ohne.sort()).toEqual([".ak-eingabe", ".ak-titel", ".assistent-look .ak-eingabe:focus-visible"]);
    expect(nurRegeln).toMatch(/\.ak-feld-kachel:focus-within \{ border-color: var\(--focus\)/);
  });
});

describe("Look der Musterseite: Schrift aus dem Repository (kein Google-Abruf)", () => {
  const neu = path.join(root, "src/app/app/turniere/neu");
  it("die Anzeigeschrift kommt per next/font/local aus Dateien im Repository, mit Lizenztext", () => {
    const code = readFileSync(path.join(neu, "anzeige-font.ts"), "utf8");
    expect(code).toContain('from "next/font/local"');
    expect(code).not.toMatch(/next\/font\/google/);
    for (const datei of ["BarlowCondensed-700.woff2", "BarlowCondensed-800.woff2"]) {
      expect(code).toContain(datei);
      const kopf = readFileSync(path.join(neu, "fonts", datei)).subarray(0, 4).toString("latin1");
      expect(kopf, datei).toBe("wOF2"); // echte WOFF2-Datei
    }
    const lizenz = readFileSync(path.join(neu, "fonts/OFL.txt"), "utf8");
    expect(lizenz).toMatch(/SIL OPEN FONT LICENSE Version 1\.1/);
    expect(lizenz).toMatch(/Copyright 2017 The Barlow Project Authors/);
  });
  it("kein Stil und keine Komponente des Ablaufs lädt etwas von außen (kein @import, keine fremde URL)", () => {
    expect(nurRegeln.replace("xmlns='http://www.w3.org/2000/svg'", "")).not.toMatch(/@import|https?:\/\//); // der Namensraum im eingebetteten SVG ist keine Anfrage
    for (const f of ["TurnierAssistent.tsx", "assistent-look.tsx", "anzeige-font.ts"]) expect(readFileSync(path.join(neu, f), "utf8")).not.toMatch(/fonts\.(googleapis|gstatic)\.com/);
  });
});
