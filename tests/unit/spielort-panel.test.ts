import { describe, expect, it } from "vitest";
import { privatspielPanelSichtbar } from "@/lib/spielort";

// Backlog 569 (Review 49ea07bf): EINE Bedingung für „Feld Halle und Termin“ (Lobby-Seite) und „Spielort ändern“ (Übersicht): nur der Veranstalter, nur im Status lobby.
const HEIM = "t-heim";
const GAST = "t-gast";
const fall = (kind: string, status: string, adminOf: string[]) => privatspielPanelSichtbar({ kind, status, homeId: HEIM, adminOf });

describe("privatspielPanelSichtbar", () => {
  it("Veranstalter (Captain des Heim-Teams): nur im Status lobby", () => {
    expect(fall("private", "lobby", [HEIM])).toBe(true);
    for (const status of ["confirmed", "cancelled", "played"]) expect(fall("private", status, [HEIM]), status).toBe(false);
  });
  it("Gast-Captain und Plattform-Admin ohne Heim-Team nie, in keinem Status", () => {
    for (const status of ["lobby", "confirmed", "cancelled", "played"]) {
      expect(fall("private", status, [GAST]), `Gast ${status}`).toBe(false);
      expect(fall("private", status, []), `Admin ${status}`).toBe(false);
    }
  });
  it("Teamspiele haben kein Panel", () => {
    expect(fall("team", "lobby", [HEIM])).toBe(false);
  });
});
