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
  it("Spielseite zeigt den Hinweis bei gesetztem Merkmal: solange das Spiel nicht beendet oder abgesagt ist, und beim offenen K.-o.-Gleichstand (Status played)", () => {
    const page = readFileSync("src/app/spiele/[id]/page.tsx", "utf8");
    expect(page).toContain('{v?.eigenspiel && match.status !== "cancelled" && (match.status !== "played" || Boolean(tie?.offen)) && (');
    expect(page).toContain('data-testid="eigenspiel-hinweis">{EIGENSPIEL_TEXT}</p>');
  });
});

describe("Eigenspiel-Sperre: Bracket", () => {
  it("befangene Veranstalter/Admins sehen statt Entscheidung und Kampflos den Hinweis", () => {
    const b = readFileSync("src/app/turniere/[id]/BracketView.tsx", "utf8");
    expect(b).toContain('data-testid="eigenspiel-bracket">{EIGENSPIEL_TEXT}</p>');
    expect(b).toContain("{m.pendingShootout && manage && !m.eigenspiel && m.teamA && m.teamB && (");
    expect(b).toContain("{manage && !m.eigenspiel && !done && m.matchId && m.teamA && m.teamB && (");
  });
});
