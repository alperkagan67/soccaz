import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Backlog 569 (Review 9f6cb161): wer den Spielort eines Privatspiels sehen oder ändern darf; waehleHalle nimmt nur aktive, freigegebene Hallen.
const src = (f: string) => readFileSync(f, "utf8").replace(/\r\n/g, "\n");
const seite = src("src/app/lobby/[id]/page.tsx");
const uebersicht = src("src/app/lobby/[id]/uebersicht/page.tsx");

describe("Spielort-Ansicht bei Privatspielen ohne Plattform-Halle", () => {
  it("Nicht-Veranstalter (Gast-Captain, Plattform-Admin) bekommen den Ort lesend oder einen Hinweis; das Feld fehlt nur dem, der das Panel sieht", () => {
    expect(seite).toContain("const panelSichtbar = privatspielPanelSichtbar(");
    expect(seite).toContain("{!open && !match.venueName && !ortFeldOffen && (match.venueText ? <VenueBox"); // der Veranstalter sieht einen alten Freitext-Ort weiter (Erstnutzer 569, Auflage 4)
    expect(seite).toContain(": !panelSichtbar && <p id=\"spielort\"");
    expect(seite).not.toContain("{!open && !match.venueName && !(active && v.canManage) && (");
  });
  it("Übersicht: „Spielort ändern“ bei Privatspielen nur für den Veranstalter", () => {
    expect(uebersicht).toContain('(match.kind !== "private" || privatspielPanelSichtbar(');
  });
  it("?ort=1 fokussiert bei Privatspielen das Feld im Panel", () => {
    expect(seite).toContain("<PrivateHallSection matchId={match.id} userId={user?.id ?? null} fokus={ortAendernGewuenscht} />");
    const panel = src("src/app/lobby/[id]/PrivateHallPanel.tsx");
    expect(panel).toContain('document.getElementById("phVenueId")');
    expect(src("src/app/lobby/[id]/PrivateHallSection.tsx")).toContain("fokus={fokus}");
  });
});

// waehleHalle gegen eine nachgebaute Datenbank: nur aktiv UND freigegeben ist wählbar
let zeile: { id: string; name: string; active: boolean; approvalStatus: string } | undefined;
vi.mock("@/db", () => ({ db: { select: () => ({ from: () => ({ where: async () => (zeile ? [zeile] : []) }) }) } }));
vi.mock("next/server", () => ({ connection: async () => {} }));
const { waehleHalle } = await import("@/server/venues");
const ID = "11111111-1111-4111-8111-111111111111";

describe("waehleHalle: aktiv und freigegeben", () => {
  beforeEach(() => { zeile = undefined; });
  it("nimmt eine aktive, freigegebene Halle", async () => {
    zeile = { id: ID, name: "Halle A", active: true, approvalStatus: "approved" };
    expect(await waehleHalle(ID)).toEqual({ id: ID, name: "Halle A" });
  });
  it("lehnt inaktiv, nicht freigegeben und unbekannt ab (Deutsch und Englisch)", async () => {
    for (const z of [{ active: false, approvalStatus: "approved" }, { active: true, approvalStatus: "requested" }, { active: false, approvalStatus: "rejected" }, undefined]) {
      zeile = z ? { id: ID, name: "X", ...z } : undefined;
      await expect(waehleHalle(ID)).rejects.toThrow("Wähle eine Halle.");
      await expect(waehleHalle(ID, "en")).rejects.toThrow("Choose a hall.");
    }
  });
});
