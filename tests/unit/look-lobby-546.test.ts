import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Backlog 546: kompakter Lobbytitel am Handy. Spielstärke und „Was ist das?“ stehen (wieder) im Kopf; dass die Hauptaktion erreichbar bleibt, leistet die feste Aktionsleiste.
const seite = readFileSync("src/app/lobby/[id]/page.tsx", "utf8").replace(/\r\n/g, "\n");
const css = readFileSync("src/components/look/look.css", "utf8").replace(/\r\n/g, "\n");

describe("Lobby: Kopf", () => {
  it("der Kopf im Look bekommt Spielstärke und Erklärung, es gibt keinen zweiten Ort dafür", () => {
    const aufruf = seite.slice(seite.indexOf("<LobbyKopf"), seite.indexOf("<LobbyStand"));
    expect(aufruf).toContain("erklaerung={erklaerung}");
    expect(aufruf).toContain("chance={!isPrivate ?");
    expect(seite).not.toContain("LobbyHinweise");
  });
  it("die Aktionsleiste steht genau einmal, nach „Dein Stand“ und vor den Handlungs-Panels", () => {
    expect(seite.split("<LobbyAktionsleiste")).toHaveLength(2);
    const ort = seite.indexOf("<LobbyAktionsleiste");
    for (const davor of ["<LobbyStand", 'data-testid="lobby-stand"']) expect(seite.indexOf(davor), davor).toBeLessThan(ort);
    for (const danach of ["<ChallengePanel", "<SchedulingPanel", "<MyActions"]) expect(seite.indexOf(danach), danach).toBeGreaterThan(ort);
  });
  it("der Block für die Verdichtung gilt nur am Handy und nur für die Lobby im Look", () => {
    const block = css.slice(css.indexOf("/* Backlog 546"));
    expect(block).toContain("@media (max-width: 639px) {");
    const regeln = block.split("\n").filter((z) => z.includes("{") && !z.startsWith("@media") && !z.startsWith("/*"));
    expect(regeln.length).toBeGreaterThan(0);
    for (const z of regeln) expect(z.trim()).toMatch(/^\.look \[data-lobbyseite\]/);
  });
  it("alter Kopf: h1 ist text-xl mit sm:text-3xl", () => {
    expect(seite).toContain('<h1 className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xl font-bold sm:text-3xl" aria-label=');
    expect(seite).not.toContain("text-2xl font-bold sm:text-3xl");
  });
});
