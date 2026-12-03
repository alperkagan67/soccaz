import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { lobbyPhase, phaseAktiv, PHASE_LABEL } from "@/lib/lobby-phase";
import { lobbyStand, type LobbyStandInput } from "@/lib/lobby-stand";

// Backlog 430: Kopf, aktiv-Flag und „Dein Stand“ kommen aus EINER Phase (Datenbankuhr).
const jetzt = new Date("2026-12-05T18:00:00Z");
const vor = (min: number) => new Date(jetzt.getTime() - min * 60_000);
const nach = (min: number) => new Date(jetzt.getTime() + min * 60_000);

describe("lobbyPhase", () => {
  it("Termin in der Zukunft: offen (lobby) bzw. bestätigt (confirmed), beide aktiv", () => {
    expect(lobbyPhase("lobby", nach(5), jetzt)).toBe("offen");
    expect(lobbyPhase("confirmed", nach(5), jetzt)).toBe("bestaetigt");
    expect(phaseAktiv("offen") && phaseAktiv("bestaetigt")).toBe(true);
  });
  it("Termin erreicht oder vorbei, Status noch lobby/confirmed: vorbei, nicht mehr aktiv (auch genau zum Anstoß)", () => {
    for (const st of ["lobby", "confirmed"]) {
      expect(lobbyPhase(st, jetzt, jetzt), st).toBe("vorbei");
      expect(lobbyPhase(st, vor(1), jetzt), st).toBe("vorbei");
    }
    expect(phaseAktiv("vorbei")).toBe(false);
  });
  it("die Endstatus gewinnen über den Termin, nie aktiv", () => {
    expect(lobbyPhase("cancelled", nach(60), jetzt)).toBe("abgesagt");
    expect(lobbyPhase("played", vor(60), jetzt)).toBe("gespielt");
    expect(lobbyPhase("disputed", vor(60), jetzt)).toBe("strittig");
    for (const p of ["abgesagt", "gespielt", "strittig"] as const) expect(phaseAktiv(p), p).toBe(false);
  });
  it("jede Phase hat ein Kopfwort; vorbei sagt nicht 'Wartet auf Spieler' oder 'Bestätigt'", () => {
    expect(PHASE_LABEL.vorbei.label).toBe("Termin vorbei");
    expect(PHASE_LABEL.offen.label).toBe("Wartet auf Spieler");
    expect(PHASE_LABEL.bestaetigt.label).toBe("Bestätigt");
    expect(Object.keys(PHASE_LABEL).sort()).toEqual(["abgesagt", "bestaetigt", "gespielt", "offen", "strittig", "vorbei"]);
  });
});

describe("Dein Stand folgt der Phase", () => {
  const basis: LobbyStandInput = {
    signedIn: true, status: "lobby", active: false, planning: false, challengePending: false, challengeRole: "viewer", participant: true, hasTeam: true, ready: false,
    canJoin: false, canJoinAsSubstitute: false, teamFull: false, cardOn: false, cardReady: false, chargeFailure: null, minReady: 4, finalTeam: null,
  };
  it("lobby/confirmed mit vergangenem Termin: kein Ergebnisversprechen", () => {
    for (const status of ["lobby", "confirmed"]) {
      const s = lobbyStand({ ...basis, status });
      expect(s.zeile, status).toBe("Der Termin ist vorbei. Ein Ergebnis liegt noch nicht vor.");
      expect(s.aktion, status).toBe("spielseite");
    }
  });
  it("gespielt/strittig: wie bisher, das Ergebnis steht auf der Spielseite", () => {
    for (const status of ["played", "disputed"]) expect(lobbyStand({ ...basis, status }).zeile, status).toContain("Das Ergebnis steht auf der Spielseite");
  });
});

describe("Wächter: eine Wahrheit, Datenbankuhr", () => {
  const lies = (p: string) => readFileSync(p, "utf8");
  it("getLobby leitet active aus der Phase ab und nimmt die Datenbankuhr, nicht Date.now()", () => {
    const s = lies("src/server/lobby.ts");
    expect(s).toContain("dbJetzt: sql<string>`now()`");
    expect(s).toContain("const phase = lobbyPhase(match.status, match.startsAt, new Date(dbJetzt));");
    expect(s).toContain("const active = phaseAktiv(phase);");
    expect(s).not.toMatch(/match\.startsAt\.getTime\(\) > Date\.now\(\)/);
    // Restpunkt aus dem security-Review: die Rechengröße dbJetzt verlässt getLobby nicht im match-Objekt (sonst erreichbar für Client-Komponenten)
    expect(s).toContain("const { dbJetzt, ...matchOhneUhr } = match;");
    expect(s).toContain("match: matchOhneUhr,");
    expect(s).not.toMatch(/\n    match,\n/);
  });
  it("der Kopf der Lobby-Seite nimmt das Wort und den Ton aus der Phase, nicht aus dem Rohstatus", () => {
    const p = lies("src/app/lobby/[id]/page.tsx");
    expect(p).toContain("const status = PHASE_LABEL[view.phase];");
    expect(p).toContain("STATUS_TON_LOBBY[view.phase]");
    expect(p).not.toContain("STATUS[match.status]");
    expect(lies("src/app/lobby/[id]/LobbyLook.tsx")).toContain("vorbei: \"neutral\"");
  });
});
