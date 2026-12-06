import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Backlog 641 (Teil): Die Turnierseite hat keine Schrift unter 14 px (text-sm statt text-xs).
// Ganze Seite: keine 12-px-Schrift (text-xs) mehr in der Turnierseite und im Link-Block; Legende, Teamzeilen, Spielplan eingeschlossen.
const seite = readFileSync("src/app/turniere/[id]/page.tsx", "utf8");
const kopie = readFileSync("src/app/turniere/[id]/CopyLink.tsx", "utf8");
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
  it("keine Zeile der Turnierseite und des Link-Blocks enthält text-xs", () => {
    for (const [datei, quelle] of [["page.tsx", seite], ["CopyLink.tsx", kopie]] as const) {
      const treffer = quelle.split("\n").map((z, i) => [i + 1, z] as const).filter(([, z]) => klein(z)).map(([n]) => `${datei}:${n}`);
      expect(treffer).toEqual([]);
    }
  });
  it("Gegenprobe: text-xs wird erkannt", () => {
    expect(klein('<p className="text-xs text-muted">')).toBe(true);
    expect(klein('<p className="text-sm text-muted">')).toBe(false);
  });
});
