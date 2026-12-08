import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TopScorers } from "@/app/teams/[slug]/TopScorers";
import { Torjaeger } from "@/app/teams/[slug]/TeamLook";

// Torjägerliste (Nutzerentscheid Orchestrator 07.12.): Namen privater Profile bleiben, aber ohne Profil-Link und ohne weitere Felder; Gäste und Hallenbetreiber bekommen den Block gar nicht.
const liste = [
  { id: "offen-1", name: "Offene Olga", profilOffen: true, goals: 4 },
  { id: "privat-1", name: "Private Paula", profilOffen: false, goals: 3 },
];
const html = (el: ReturnType<typeof createElement>) => renderToStaticMarkup(el);

describe("Torjäger: private Profile", () => {
  for (const [name, bauen] of [
    ["Standard-Ansicht", (viewer: { kind: "member" | "hall" | "guest" }) => createElement(TopScorers, { scorers: liste, viewer: viewer as never })],
    ["neuer Look", (viewer: { kind: "member" | "hall" | "guest" }) => createElement(Torjaeger, { scorers: liste, sichtbar: viewer.kind === "member" })],
  ] as const) {
    it(`${name}: Name ja, Link nur bei offenem Profil, sonst nichts Weiteres`, () => {
      const h = html(bauen({ kind: "member" }));
      expect(h).toContain("Private Paula");
      expect(h).toContain("/spieler/offen-1");
      expect(h).not.toContain("/spieler/privat-1");
      expect(h).not.toMatch(/Essen|Angriff|Sturm|Elo|Profi/);
    });
    it(`${name}: Gäste und Hallenbetreiber bekommen keinen Block (also keine Namen, auch keine Initialen)`, () => {
      for (const kind of ["guest", "hall"] as const) expect(html(bauen({ kind })), kind).toBe("");
    });
  }
});
