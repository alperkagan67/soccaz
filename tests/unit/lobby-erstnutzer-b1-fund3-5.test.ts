import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Erstnutzer B1 (07.12.): Fund 3: der Wartende sah nach der Abbuchung „Das Feld steht fest“ UND darüber „Du wartest auf die Zuweisung“ (Widerspruch).
// Fund 5: der Betroffene im Nachzahlfenster sah keinen Satz, was geschieht, wenn die Zahlung nicht klappt (Absage und Erstattung, mit Rückbuchungs-Zusatz).
const q = readFileSync("src/app/lobby/[id]/LobbyClient.tsx", "utf8").replace(/\r\n/g, "\n");
const zeilen = q.split("\n");

describe("Lobby für Wartende und Betroffene (Erstnutzer B1)", () => {
  it("Fund 3: die Zeile „Du wartest auf die Zuweisung“ steht nur, solange das Feld nicht feststeht", () => {
    const i = zeilen.findIndex((l) => l.includes("Du wartest auf die Zuweisung durch einen Captain."));
    expect(i, "Zeile vorhanden").toBeGreaterThan(-1);
    expect(zeilen[i - 1] + zeilen[i], "bedingt auf feldFest").toMatch(/feldFest/);
  });
  it("Fund 5: Folgen-Satz mit Absage, Erstattung und Zusatz, nur solange das Fenster läuft", () => {
    const i = zeilen.findIndex((l) => l.includes('data-testid="charge-failed-folgen"'));
    expect(i, "Satz vorhanden").toBeGreaterThan(-1);
    const block = zeilen.slice(Math.max(0, i - 2), i + 2).join("\n");
    expect(block).toContain("wird das Spiel abgesagt");
    expect(block).toContain("RUECKBUCHUNG_ZUSATZ_DE");
    expect(block, "nur vor Fensterende").toMatch(/fall !== "abgelaufen"/);
  });
  it("Fund 3 (Teil 1): Hinweis, dass eine Zuweisung die Bestätigungen zurücksetzt, steht in der Warteliste der Captains", () => {
    const seite = readFileSync("src/app/lobby/[id]/page.tsx", "utf8").split(String.fromCharCode(13)).join("");
    const i = seite.indexOf("zuweisung-setzt-zurueck");
    expect(i, "Hinweis vorhanden").toBeGreaterThan(-1);
    expect(seite.slice(i - 250, i + 250)).toContain("finalTeams.some");
    expect(seite.slice(i, i + 400)).toContain("müssen beide Captains neu bestätigen");
  });
});
