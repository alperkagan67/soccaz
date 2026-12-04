import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LobbyHinweise } from "@/app/lobby/[id]/LobbyLook";

// Backlog 546: kompakter Lobbykopf im Look; Spielstärke und „Was ist das?“ stehen unter dem Handlungsbereich.
const seite = readFileSync("src/app/lobby/[id]/page.tsx", "utf8").replace(/\r\n/g, "\n");
const css = readFileSync("src/components/look/look.css", "utf8").replace(/\r\n/g, "\n");

describe("Lobby im Look: kompakter Kopf (546)", () => {
  it("die Seite gibt dem Kopf weder Spielstärke noch Erklärung mit, und der Kopf zeigt beides nicht selbst", () => {
    const aufruf = seite.slice(seite.indexOf("<LobbyKopf"), seite.indexOf("<LobbyStand"));
    expect(aufruf).toContain("heim={match.homeName}");
    expect(aufruf).not.toMatch(/\b(chance|erklaerung)=/);
    const bausteine = readFileSync("src/app/lobby/[id]/LobbyLook.tsx", "utf8");
    const kopf = bausteine.slice(bausteine.indexOf("export function LobbyKopf"), bausteine.indexOf("export function LobbyHinweise"));
    expect(kopf).toContain("lobby-kopf-stand");
    expect(kopf).not.toMatch(/win-chance|erklaerung|chance/);
  });
  it("die Hinweise zeigen beides; ohne Spielstärke (Privatspiel) nur die Erklärung", () => {
    const erklaerung = createElement("details", { "data-testid": "lobby-erklaerung" });
    const mit = renderToStaticMarkup(createElement(LobbyHinweise, { chance: "Siegchance 50 % zu 50 %", erklaerung }));
    expect(mit).toContain('data-testid="win-chance"');
    expect(mit).toContain("lobby-erklaerung");
    expect(renderToStaticMarkup(createElement(LobbyHinweise, { erklaerung }))).not.toContain("win-chance");
  });
  it("die Hinweise stehen nur im Look und erst nach „Dein Stand“ und den Handlungs-Panels", () => {
    const ort = seite.indexOf("<LobbyHinweise");
    expect(seite).toContain("{imLook && (\n        <LobbyHinweise");
    for (const davor of ["<LobbyStand", "<ChallengePanel", "<SchedulingPanel", "{!open && fristHinweis}"]) expect(seite.indexOf(davor), davor).toBeLessThan(ort);
    expect(ort).toBeLessThan(seite.indexOf("<LobbyCaptainBarFor"));
    expect(seite.split("<LobbyHinweise")).toHaveLength(2);
  });
  it("der Block für die Verdichtung gilt nur am Handy und nur für die Lobby im Look", () => {
    const block = css.slice(css.indexOf("/* Backlog 546"));
    expect(block).toContain("@media (max-width: 639px) {");
    const regeln = block.split("\n").filter((z) => z.includes("{") && !z.startsWith("@media") && !z.startsWith("/*"));
    expect(regeln.length).toBeGreaterThan(0);
    for (const z of regeln) expect(z.trim()).toMatch(/^\.look \[data-lobbyseite\]/);
  });
});

describe("alter Kopf (546): Titel am Handy kleiner, ab sm unverändert", () => {
  it("h1 ist text-xl mit sm:text-3xl", () => {
    expect(seite).toContain('<h1 className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xl font-bold sm:text-3xl" aria-label=');
    expect(seite).not.toContain("text-2xl font-bold sm:text-3xl");
  });
});
