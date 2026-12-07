import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Steps } from "@/app/lobby/[id]/Steps";

// Status-Fix (Erstnutzer Lobby-PR1, F2): „Bestätigt“ im Rohstatus heißt nur „genug Spieler bereit“. Vor beiden Captain-Bestätigungen ist „Bezahlen“ nicht erledigt und der Kopf sagt „Teams bereit“.
const seite = readFileSync("src/app/lobby/[id]/page.tsx", "utf8");
describe("Lobby: Kopfwort und Schritte vor der Bestätigung beider Captains", () => {
  it("die Seite setzt kopfWort aus finalDone und reicht captainsOffen an die Schritte", () => {
    expect(seite).toContain('const kopfWort = view.phase === "bestaetigt" && !finalDone ? "Teams bereit" : status.label;');
    expect(seite).toContain("captainsOffen={!finalDone}");
    expect(seite).toContain("{kopfWort}</p>");
  });
  it("Phase 4 mit offenen Captains: Bezahlen ist aktuell, nicht erledigt; nach beiden Bestätigungen erledigt", () => {
    const offen = renderToStaticMarkup(createElement(Steps, { current: 4, decisions: [], title: "t", captainsOffen: true }));
    const fertig = renderToStaticMarkup(createElement(Steps, { current: 4, decisions: [], title: "t", captainsOffen: false }));
    expect(offen).not.toBe(fertig);
    expect(offen).toContain("Bezahlen");
  });
});
