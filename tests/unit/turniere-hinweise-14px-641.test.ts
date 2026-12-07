import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Backlog 641 (Teil): Die Turnierseite hat keine Schrift unter 14 px (text-sm statt text-xs).
// Ganze Seite: keine 12-px-Schrift (text-xs) mehr in der Turnierseite und im Link-Block; Legende, Teamzeilen, Spielplan eingeschlossen.
const seite = readFileSync("src/app/turniere/[id]/page.tsx", "utf8");
const kopie = readFileSync("src/app/turniere/[id]/CopyLink.tsx", "utf8");
const WURZEL = "src/app/turniere/[id]";
const dateien = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? dateien(path.join(dir, e.name)) : /.(ts|tsx)$/.test(e.name) ? [path.join(dir, e.name)] : []));
const zeileMit = (quelle: string, muster: string): string => quelle.split("\n").find((z) => z.includes(muster)) ?? "";
const klein = (z: string): boolean => /\btext-xs\b/.test(z);

describe("Hinweise der Turnierseite sind 14 px", () => {
  const faelle: [string, string, string][] = [
    ["Link-Hinweis „Nur wer diesen Link hat“", kopie, "Nur wer diesen Link hat"],
    ["Spielplan-Hinweis", seite, "Zwei Plätze, Beginn"],
    ["Gratis-Hinweis", seite, "ZP.tournamentFreeNote"],
    ["Tiebreak-Regel", seite, 'data-testid="tiebreak-regel"'],
    ["Hinweis nach Absage der Halle", seite, "ZP.hallDeclinedCancelNote"],
    ["Hinweis zum Ersetzen von Teams", seite, "Du kannst Teams entfernen und durch neue ersetzen"],
  ];
  for (const [name, quelle, muster] of faelle) {
    it(name, () => {
      const z = quelle === seite && muster === "Zwei Plätze, Beginn" ? (quelle.split("\n")[quelle.split("\n").findIndex((l) => l.includes(muster)) - 1] ?? "") : zeileMit(quelle, muster);
      expect(z, "Zeile gefunden").not.toBe("");
      expect(klein(z), `${name}: text-xs`).toBe(false);
      expect(z, name).toContain("text-sm");
    });
  }
  it("keine Datei unter src/app/turniere/[id]/ (Seite, Kindkomponenten, Druckansicht) hat text-xs oder eine feste Schrift unter 14 px", () => {
    const feste = /text-\[(?:[0-9]|1[0-3])px\]/;
    const treffer = dateien(WURZEL).flatMap((d) =>
      readFileSync(d, "utf8").split("\n").map((z, i) => [i + 1, z] as const).filter(([, z]) => klein(z) || feste.test(z)).map(([n]) => `${path.relative(WURZEL, d)}:${n}`),
    );
    expect(treffer).toEqual([]);
  });
  it("jeder ActionButton der Turnierseite bekommt eine eigene className (der Standard des Bausteins ist text-xs, 12 px); ohne text-xs", () => {
    const ohne = seite.split("\n").map((z, i) => [i + 1, z] as const).filter(([, z]) => z.includes("<ActionButton ") && !/className="/.test(z)).map(([n]) => n);
    expect(ohne).toEqual([]);
  });
  it("Gegenprobe: text-xs wird erkannt", () => {
    expect(klein('<p className="text-xs text-muted">')).toBe(true);
    expect(klein('<p className="text-sm text-muted">')).toBe(false);
  });
});
