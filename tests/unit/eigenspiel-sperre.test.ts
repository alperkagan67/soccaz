import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { EIGENSPIEL_TEXT } from "@/lib/eigenspiel";
import { zahlungsWorte } from "@/lib/zahlungen-aus";

// Eigenspiel-Sperre: die Meldung nennt, WER stattdessen entscheiden darf, und steht auf der Spielseite.
describe("Eigenspiel-Sperre: Meldung", () => {
  it("nennt den Grund und wer stattdessen einträgt; kein Zahlungswort", () => {
    expect(EIGENSPIEL_TEXT).toContain("Dein Team spielt in diesem Spiel.");
    expect(EIGENSPIEL_TEXT).toContain("Plattform-Admin ein, der zu keinem der beiden Teams gehört.");
    expect(zahlungsWorte(EIGENSPIEL_TEXT)).toEqual([]);
  });
  it("Spielseite zeigt den Hinweis bei gesetztem Merkmal, solange das Spiel nicht beendet oder abgesagt ist", () => {
    const page = readFileSync("src/app/spiele/[id]/page.tsx", "utf8");
    expect(page).toContain('{v?.eigenspiel && match.status !== "cancelled" && match.status !== "played" && (');
    expect(page).toContain('data-testid="eigenspiel-hinweis">{EIGENSPIEL_TEXT}</p>');
  });
});
