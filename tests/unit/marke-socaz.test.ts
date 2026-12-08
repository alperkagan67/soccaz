import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Marke (Nutzerauftrag 4a): sichtbar heißt das Produkt "Socaz", nie "Soccaz". Technische Namen (Repo, Datenbank, Rollen, Schlüssel, Domains) bleiben
// und enthalten "soccaz" klein oder als Teil eines Namens; geprüft wird nur die Schreibweise "Soccaz" in Quelltext OHNE Kommentare.
// Keine Ausnahme mehr: auch der Mandatstext der Karte (card-setup.ts) schreibt „Socaz“ (Backlog 651). Alte Einwilligungen behalten ihren gespeicherten Wortlaut (mandate_text in der Datenbank), das berührt den Quelltext nicht.
const AUSNAHME_DATEIEN = new Set<string>();
const AUSNAHME_ZEILEN: Array<{ datei: string; schluessel: string }> = [];

function dateien(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) dateien(p, out);
    else if (/\.(ts|tsx|mts)$/.test(name)) out.push(p.split("\\").join("/"));
  }
  return out;
}

/** Entfernt // und /* *​/ Kommentare, lässt Zeichenketten (' " `) unberührt; Zeilenzahl bleibt erhalten. */
function ohneKommentare(code: string): string {
  let out = "";
  let i = 0;
  let quote: string | null = null;
  while (i < code.length) {
    const c = code[i];
    const n = code[i + 1];
    if (quote) {
      out += c;
      if (c === "\\") {
        out += n ?? "";
        i += 2;
        continue;
      }
      if (c === quote) quote = null;
      i += 1;
      continue;
    }
    if (c === "/" && n === "/") {
      while (i < code.length && code[i] !== "\n") i += 1;
      continue;
    }
    if (c === "/" && n === "*") {
      i += 2;
      while (i < code.length && !(code[i] === "*" && code[i + 1] === "/")) {
        if (code[i] === "\n") out += "\n";
        i += 1;
      }
      i += 2;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") quote = c;
    out += c;
    i += 1;
  }
  return out;
}

/** JSX-Text kann Apostrophe enthalten (nicht Zeichenkette): dann hilft die Zeilen-Prüfung, die Zeichenketten nur grob verfolgt. */
function funde(datei: string): string[] {
  const roh = INHALT.get(datei)!;
  const code = ohneKommentare(roh);
  return code
    .split("\n")
    .map((z, i) => ({ z, nr: i + 1 }))
    .filter(({ z }) => z.includes("Soccaz"))
    .filter(({ z }) => !AUSNAHME_ZEILEN.some((a) => a.datei === datei && z.includes(a.schluessel)))
    .map(({ z, nr }) => `${datei}:${nr}: ${z.trim().slice(0, 110)}`);
}

// Backlog 721e: Quellen EINMAL beim Laden der Datei lesen; im Testfall zählt das Lesen gegen das Zeitlimit und kippt unter Last.
const INHALT = new Map(dateien("src").map((d) => [d, readFileSync(d, "utf8")]));

describe("Marke: sichtbar Socaz, nie Soccaz", () => {
  it("kein 'Soccaz' in Quelltext außerhalb von Kommentaren (keine Ausnahme)", () => {
    const alle = [...INHALT.keys()].filter((d) => !AUSNAHME_DATEIEN.has(d));
    const treffer = alle.flatMap(funde);
    expect(treffer, `Schreibweise "Soccaz" in sichtbaren Texten, richtig ist "Socaz":\n${treffer.join("\n")}`).toEqual([]);
  });

  it("die Ausnahmen sind wirklich nötig (sonst streichen)", () => {
    for (const d of AUSNAHME_DATEIEN) expect(ohneKommentare(readFileSync(d, "utf8")), d).toContain("Soccaz");
    for (const a of AUSNAHME_ZEILEN) {
      const zeilen = ohneKommentare(readFileSync(a.datei, "utf8")).split("\n").filter((z) => z.includes(a.schluessel));
      expect(zeilen.some((z) => z.includes("Soccaz")), `${a.datei} ${a.schluessel}`).toBe(true);
    }
  });

  it("die Rechtstext-Ablage für die Kanzlei (docs/recht/*.md) nennt das Produkt Socaz, nie Soccaz (technische Namen wie Pfade stehen dort nicht)", () => {
    const md = readdirSync("docs/recht").filter((n) => n.endsWith(".md"));
    expect(md.length).toBeGreaterThan(0);
    const treffer = md.filter((n) => readFileSync(join("docs/recht", n), "utf8").includes("Soccaz"));
    expect(treffer, `Schreibweise "Soccaz" in docs/recht: ${treffer.join(", ")}`).toEqual([]);
  });

  it("der Kommentar-Filter erhält Zeichenketten mit Doppelschrägstrich (URLs) und entfernt Kommentare", () => {
    const code = 'const u = "https://example.test/a"; // Soccaz im Kommentar\n/* Soccaz\nmehrzeilig */ const t = "Socaz";\n';
    const r = ohneKommentare(code);
    expect(r).toContain("https://example.test/a");
    expect(r).not.toContain("Soccaz");
    expect(r.split("\n").length).toBe(code.split("\n").length);
  });
});
