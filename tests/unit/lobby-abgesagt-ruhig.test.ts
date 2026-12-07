import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Eine abgesagte Lobby ist ruhig: keine Zahlungstexte, keine Ampel, kein "Live", kein Wartebereich; der Absagegrund wird je Betrachter gelesen.
const seite = readFileSync("src/app/lobby/[id]/page.tsx", "utf8").replace(/\r\n/g, "\n");
const lobby = readFileSync("src/server/lobby.ts", "utf8").replace(/\r\n/g, "\n");

describe("Lobby-Seite bei status cancelled", () => {
  it("Kartenmodell und damit Kosten-Karte, Ampel und Kartenhinweise sind bei abgesagten Spielen aus", () => {
    expect(seite).toContain("const cardOn = cardOnRoh && !abgesagt;");
    expect(seite).toContain("const abgesagt = match.status === \"cancelled\";");
  });
  it("'Live' steht nicht bei abgesagten Spielen (Kopf im Look und ohne Look)", () => {
    expect(seite).toContain("live={abgesagt ? undefined :");
    expect(seite).toContain("{!abgesagt && <LiveIndicator");
    expect(seite.match(/<LiveIndicator/g)?.length).toBe(2);
  });
  it("kein Wartebereich 'Ersatzspieler warten auf Zuweisung' bei abgesagten Spielen", () => {
    expect(seite).toContain("{pendingStrangers.length > 0 && !abgesagt && (");
  });
  it("der Hinweis nennt den Grund so, wie ihn diese Person liest (absagegrundFuerBetrachter)", () => {
    expect(seite).toContain("absagegrundFuerBetrachter(db, match.id, user?.id ?? null)");
    expect(seite).toContain("data-testid=\"abgesagt-hinweis\"");
  });
  it("die Ampel fällt bei abgesagten Kartenspielen nicht auf das Altmodell zurück (Legende und Spielerzeilen)", () => {
    expect(seite).toContain("{canSeeLights && !abgesagt && (kartenAnzeige ?");
    expect(seite).toContain(": canSeeLights && !abgesagt ? <PlayerLight");
    expect(seite).not.toMatch(/canSeeLights (\?|&& \()/);
  });
  it("die Bezahlt-Texte des alten Modells (paymentsOn) hängen am Roh-Schalter, nicht am abgesagten Spiel", () => {
    expect(seite).toContain("paymentsOn={payments.enabled && !cardOnRoh}");
  });
});

describe("Absage-Mitteilung", () => {
  it("je Empfänger der passende Absagesatz (Zahlungslage), gleiche Texte zusammen gesendet", () => {
    expect(lobby).toContain("zahlungslagen(tx, match.id)");
    expect(lobby).toContain("absagegrundFuer(reason, lagen.has(u), lagen.get(u))");
  });
});
