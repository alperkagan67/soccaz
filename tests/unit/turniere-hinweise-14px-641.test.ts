import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Backlog 641 (Teil): Hinweisabsätze der Turnierseite sind mindestens 14 px (text-sm), nicht 12 px (text-xs).
// Noch offen (Rest 641): Legende (nach 618), Teamzeilen und Anmeldeformular.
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
  it("Gegenprobe: text-xs wird erkannt", () => {
    expect(klein('<p className="text-xs text-muted">')).toBe(true);
    expect(klein('<p className="text-sm text-muted">')).toBe(false);
  });
});
