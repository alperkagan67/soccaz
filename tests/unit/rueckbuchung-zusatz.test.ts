import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { HILFE_DE, HILFE_EN } from "@/lib/hilfe-texte";

// Nutzerentscheid 06.12. „Erstattung mit Rückbuchungs-Zusatz“ (Security-Fund B1): überall, wo „alle bekommen ihr Geld zurück“ versprochen wird, steht der Zusatz.
// Anlass: Texte versprachen „alles erstattet“ ohne den Hinweis, dass über die Bank zurückgeholte Beträge nicht ein zweites Mal erstattet werden.
const DE = "Beträge, die bereits über die Bank zurückgeholt wurden, werden nicht ein zweites Mal erstattet.";
const EN = "Amounts that have already been reclaimed through the bank are not refunded a second time.";
const lesen = (p: string) => readFileSync(p, "utf8").replace(/\r\n/g, "\n");

describe("Rückbuchungs-Zusatz an jeder Stelle mit Erstattungsversprechen", () => {
  it("die Sätze stehen genau einmal zentral in src/lib/rueckbuchung-zusatz.ts", () => {
    const q = lesen("src/lib/rueckbuchung-zusatz.ts");
    expect(q).toContain(DE);
    expect(q).toContain(EN);
  });
  it("Hilfe DE und EN: Frage „Geld zurück“ nennt den Zusatz", () => {
    const frageDe = JSON.stringify(HILFE_DE).split('"id":"rueckerstattung"')[1].split('"id":')[0];
    const frageEn = JSON.stringify(HILFE_EN).split('"id":"rueckerstattung"')[1].split('"id":')[0];
    expect(frageDe).toContain(DE);
    expect(frageEn).toContain(EN);
  });
  it("Mitteilung bei gescheiterter Abbuchung (Betroffener und Captain)", () => {
    const q = lesen("src/server/payments/charge-notify.ts");
    const zeilen = q.split("\n").filter((l) => l.includes("const forVictim") || l.includes("const forCaptain"));
    expect(zeilen).toHaveLength(2);
    for (const z of zeilen) expect(z, z).toContain("RUECKBUCHUNG_ZUSATZ_DE");
  });
  it("Lobby: Fenster abgelaufen (LobbyClient) und Captain-Leiste nennen die kurze Fassung", () => {
    for (const [datei, anker] of [["src/app/lobby/[id]/LobbyClient.tsx", "charge-failed-expired"], ["src/app/lobby/[id]/LobbyCaptainBar.tsx", "alle bekommen ihr Geld zurück"]] as const) {
      const q = lesen(datei);
      const zeile = q.split("\n").find((l) => l.includes(anker))!;
      expect(zeile, datei).toBeTruthy();
      expect(zeile, datei).toContain("RUECKBUCHUNG_ZUSATZ_KURZ_DE");
    }
  });
  it("Absagegrund CANCEL_REASON (Fensterende) nennt den Zusatz", async () => {
    const q = lesen("src/server/payments/substitute.ts");
    const zeile = q.split("\n").find((l) => l.startsWith("export const CANCEL_REASON"))!;
    expect(zeile).toContain("RUECKBUCHUNG_ZUSATZ_DE");
  });
});
