import { describe, expect, it } from "vitest";
import { countdownText, hasFreeSlot, isConfirmable, isSubstituteByRank, mindestJeTeam, MIN_READY_PER_TEAM, teamCapacity } from "@/lib/lobby-rules";

describe("Lobby-Regeln", () => {
  it("bestätigt erst, wenn beide Teams mindestens 4 bereite Spieler haben", () => {
    expect(isConfirmable(4, 4)).toBe(true);
    expect(isConfirmable(5, 3)).toBe(false);
    expect(isConfirmable(0, 6)).toBe(false);
  });
  it("sechster Spieler und Fremde sind Ersatz", () => {
    expect(isSubstituteByRank(0, false)).toBe(false);
    expect(isSubstituteByRank(4, false)).toBe(false);
    expect(isSubstituteByRank(5, false)).toBe(true);
    expect(isSubstituteByRank(0, true)).toBe(true);
  });
  it("höchstens 6 Spieler pro Team", () => {
    expect(hasFreeSlot(5)).toBe(true);
    expect(hasFreeSlot(6)).toBe(false);
  });
  it("Countdown-Text", () => {
    expect(countdownText(-1)).toBe("Anstoß erreicht");
    expect(countdownText(20 * 60_000)).toBe("in 20 Min");
    expect(countdownText(150 * 60_000)).toBe("in 2 Std 30 Min");
    expect(countdownText(26 * 3_600_000)).toBe("in 1 Tag 2 Std");
    expect(countdownText(50 * 3_600_000)).toBe("in 2 Tagen 2 Std");
  });
  it("Mindestzahl je Team folgt dem Spielformat: Privatspiele mit 4, 6, 8, 10 Spielern; Teamspiele immer 4", () => {
    expect(mindestJeTeam({ kind: "private", maxPlayers: 4 })).toBe(2);
    expect(mindestJeTeam({ kind: "private", maxPlayers: 6 })).toBe(3);
    expect(mindestJeTeam({ kind: "private", maxPlayers: 8 })).toBe(4);
    expect(mindestJeTeam({ kind: "private", maxPlayers: 10 })).toBe(4);
    expect(mindestJeTeam({ kind: "private", maxPlayers: 22 })).toBe(4);
    expect(mindestJeTeam({ kind: "private", maxPlayers: null })).toBe(4); // Standard 10
    expect(mindestJeTeam({ kind: "team", maxPlayers: null })).toBe(MIN_READY_PER_TEAM);
    expect(mindestJeTeam({ kind: "team", maxPlayers: 4 })).toBe(MIN_READY_PER_TEAM); // maxPlayers zählt nur bei Privatspielen
  });
  it("die Mindestzahl ist nie größer als die Plätze je Team (sonst nie bestätigbar)", () => {
    for (let n = 4; n <= 22; n += 2) expect(mindestJeTeam({ kind: "private", maxPlayers: n })).toBeLessThanOrEqual(teamCapacity({ kind: "private", maxPlayers: n }));
  });
  it("isConfirmable mit eigener Mindestzahl: 2 gegen 2 ist mit 2 bereiten je Team bestätigbar, mit Standard 4 nicht", () => {
    expect(isConfirmable(2, 2, 2)).toBe(true);
    expect(isConfirmable(2, 1, 2)).toBe(false);
    expect(isConfirmable(2, 2)).toBe(false);
    expect(isConfirmable(4, 4)).toBe(true);
  });
});
