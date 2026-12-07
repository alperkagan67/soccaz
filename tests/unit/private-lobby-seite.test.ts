import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Vertrag 011 AC-16, AC-19: die Lobby-Seite im Privatspiel ohne Veto- und Terminwahl-Wörter, Bezahlen/Bereit ausgeblendet, Ablaufleiste Schritt 2 (Halle) in der Neuwahl.
const page = readFileSync("src/app/lobby/[id]/page.tsx", "utf8");
describe("Lobby-Seite im Privatspiel", () => {
  it("keine Terminwahl-, Veto- und Hallen-Anfrage-Daten fürs Privatspiel", () => {
    expect(page).toContain("const scheduling = isPrivate ? null : await getScheduling(match);");
    expect(page).toContain("const veto = isPrivate ? null : await getVeto(");
    expect(page).toContain("const hallCheck = isPrivate ? null : await getHallCheck(");
  });
  it("offene Neuwahl blendet Bezahlen und Bereit aus und steht in der Ablaufleiste bei Schritt 2 (Halle offen, kein Haken)", () => {
    expect(page).toContain("const open = Boolean(scheduling) || planning || (isPrivate && match.schedulingOpen);");
    expect(page).toContain("planning || (isPrivate && match.schedulingOpen) ? 2 :");
    expect(page).toContain('{!isPrivate && <button className={`btn btn-ghost w-full ${GESPERRT_KLASSEN}`} disabled aria-describedby="bereit-spaeter-grund" data-testid="bereit-spaeter">Bereit machen</button>}');
  });
  it("Texte der Ablaufleiste: eine Zeile für die Halle, kein Streichen", () => {
    expect(page).toContain('isPrivate ? "Die Halle muss zusagen." : "Die Captains streichen abwechselnd Hallen."');
    expect(page).toContain("Wartet auf die Zusage der Halle");
    expect(page).toContain("Nicht zugesagt: Halle oder Termin neu wählen");
  });
  it("Dein Stand bekommt das Flag privat", () => {
    expect(page).toContain("privat: isPrivate,");
  });
});
