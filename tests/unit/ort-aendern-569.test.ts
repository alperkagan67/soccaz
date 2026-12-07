import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Steps } from "@/app/lobby/[id]/Steps";
import { lobbyBleibtOffen } from "@/lib/lobby-fehler";

// Backlog 569, Erstnutzer-Funde 1 und 2: Ortsänderung nach beiden Bestätigungen ist über die Oberfläche erreichbar; „Bezahlen“ ist erst nach beiden Captain-Bestätigungen erledigt.
const basis = { vorAnstoss: true, eigenerFehler: false, sichtbareFehler: 0, wartetOhneKarte: false, freigabeOffen: false, kannUebernehmen: false };
const schritte = (captainsOffen: boolean) => {
  const html = renderToStaticMarkup(createElement(Steps, { current: 4, decisions: [], title: "", captainsOffen }));
  return [...html.matchAll(/<li data-state="(\w+)"/g)].map((m) => m[1]);
};

describe("Fund 1: Spielort ändern aus der Übersicht", () => {
  it("?ort=1 hält die Lobby offen (sonst Umleitung zur Übersicht); ohne den Wunsch und nach dem Anstoß nicht", () => {
    expect(lobbyBleibtOffen(basis)).toBe(false);
    expect(lobbyBleibtOffen({ ...basis, ortAendern: true })).toBe(true);
    expect(lobbyBleibtOffen({ ...basis, ortAendern: false })).toBe(false);
    expect(lobbyBleibtOffen({ ...basis, vorAnstoss: false, ortAendern: true })).toBe(false);
  });
  it("Übersicht: Knopf nur für Captains/Admins, nur ohne Abbuchung, mit Vorab-Satz; Lobby wertet ?ort=1 nur für sie und nur ohne Abbuchung aus", () => {
    const uebersicht = readFileSync("src/app/lobby/[id]/uebersicht/page.tsx", "utf8");
    expect(uebersicht).toContain("v.canManage && !abgebucht && !started && !cancelled && !match.venueName");
    expect(uebersicht).toContain("Ändert ihr den Ort, muss das andere Team ihn neu bestätigen.");
    expect(uebersicht).toContain("?ort=1");
    const lobby = readFileSync("src/app/lobby/[id]/page.tsx", "utf8");
    expect(lobby).toContain('ortAendern: ortAendernGewuenscht && v.canManage && !abgebucht');
  });
});

describe("Kopfwort: „Teams bereit“ vor der Bestätigung beider Captains, Fokus für ?ort=1", () => {
  const lobby = readFileSync("src/app/lobby/[id]/page.tsx", "utf8");
  it("Kopf sagt „Teams bereit“, solange nicht beide Captains bestätigt haben; sonst das Wort der Phase", () => {
    expect(lobby).toContain('const kopfWort = view.phase === "bestaetigt" && !finalDone ? "Teams bereit" : status.label;');
    expect(lobby).toContain("status={kopfWort}");
  });
  it("Ortsfeld wird mit ?ort=1 fokussiert und der Ort wird aus der Hallenliste gewählt", () => {
    expect(lobby).toContain("fokus={ortAendernGewuenscht}");
    const client = readFileSync("src/app/lobby/[id]/LobbyClient.tsx", "utf8");
    expect(client).toContain('document.getElementById("venue")');
    expect(client).not.toContain('"Spielort entfernt."'); // 569: der Ort wird nur noch gewählt, nie geleert
  });
});

describe("Fund 2: „Bezahlen“ erst nach beiden Captain-Bestätigungen erledigt", () => {
  it("genug Spieler bereit (Phase 4), Captains noch offen: Bezahlen ist der aktuelle Schritt, nicht erledigt", () => {
    expect(schritte(true)).toEqual(["done", "done", "current"]);
  });
  it("Gegenprobe: beide Captains bestätigt: Bezahlen erledigt", () => {
    expect(schritte(false)).toEqual(["done", "done", "done"]);
  });
  it("data-step bleibt die Phase des Spiels", () => {
    expect(renderToStaticMarkup(createElement(Steps, { current: 4, decisions: [], title: "", captainsOffen: true }))).toContain('data-step="4"');
  });
});
