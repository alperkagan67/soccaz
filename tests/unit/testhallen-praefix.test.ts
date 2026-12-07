import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Wächter: Das Aufräumen der Integrationstests (tests/cleanup.ts) löscht nur Hallen, deren Name mit "E2E " beginnt. Hallen mit anderen Namen sammeln sich in den Test-Datenbanken an
// (zuletzt weit über 1000; dadurch wurde ein Sitemap-Test rot). Geprüft werden wörtliche Namen und Namens-Konstanten an den Stellen, die Hallen anlegen.
const ORDNER = "tests/integration";
/** Legen absichtlich Hallen ohne Präfix an und löschen sie selbst. rechnungen: Rechnungen halten ihre Halle fest; das gemeinsame Aufräumen dürfte sie nicht löschen (es bräche komplett ab). */
const AUSNAHMEN = new Set(["cleanup-venues.test.ts", "hallen-seiten.test.ts", "rechnungen.test.ts"]);
const ANLAGE = /(?:insert\(venues\)\s*\.values\(|createVenue\([^,()]+,\s*|requestVenue\([^,()]+,\s*)[^\n]*?(?:\n[^\n]*?)??name:\s*([`"])((?:(?!\1).)*)\1/g;
const KONSTANTE = /const (?:PREFIX|name|nm)\b[^=\n]*=\s*(?:\([^)]*\)\s*=>\s*)?([`"])((?:(?!\1).)*Hall(?:(?!\1).)*)\1/g;

export function ohnePraefix(quelle: string): string[] {
  return [...quelle.matchAll(ANLAGE), ...quelle.matchAll(KONSTANTE)].map((m) => m[2]).filter((n) => !n.startsWith("E2E ") && !n.startsWith("${PREFIX}"));
}

describe("Testhallen heißen E2E …", () => {
  it("keine Integrationstest-Datei legt eine Halle ohne das Präfix an", () => {
    const funde = readdirSync(ORDNER)
      .filter((f) => f.endsWith(".ts") && !AUSNAHMEN.has(f))
      .flatMap((f) => ohnePraefix(readFileSync(`${ORDNER}/${f}`, "utf8")).map((n) => `${f}: ${n}`));
    expect(funde).toEqual([]);
  });
  it("Gegenprobe: der Wächter erkennt die früheren Schreibweisen", () => {
    expect(ohnePraefix("await db.insert(venues).values({ name: `Prov Halle ${nid()}`, city })")).toEqual(["Prov Halle ${nid()}"]);
    expect(ohnePraefix('await createVenue(owner.id, { name: `Neu ${nid("v")}`, city })')).toEqual(['Neu ${nid("v")}']);
    expect(ohnePraefix("await db\n  .insert(venues)\n  .values({ name: `RG Halle`, city })")).toEqual(["RG Halle"]);
    expect(ohnePraefix('const PREFIX = "Rech Halle";')).toEqual(["Rech Halle"]);
    expect(ohnePraefix("await db.insert(venues).values({ name: `E2E Halle`, city })")).toEqual([]);
  });
});
