import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MESSAGES, translate } from "@/lib/i18n";
import { teamZuKleinMeldung } from "@/server/team-pflicht";

// Team-Pflicht (Anwaltspaket): Meldungen de+en und die Stelle der Prüfung in registerTeam.
const quelle = readFileSync("src/server/tournaments.ts", "utf8");
const regTeam = quelle.slice(quelle.indexOf("export async function registerTeam("), quelle.indexOf("/** Ein Mitglied eines angemeldeten Teams tritt dem Turnier-Kader bei."));

describe("Team-Pflicht: Texte", () => {
  it("beide Sprachen haben beide Meldungen", () => {
    for (const locale of ["de", "en"] as const) for (const key of ["team.pflicht.keinTeam", "team.pflicht.zuKlein"] as const) expect(MESSAGES[locale][key], `${locale} ${key}`).toBeTruthy();
  });
  it("Du-Form, Ist/Soll und der Weg 'Einladungslink teilen'", () => {
    const de = teamZuKleinMeldung(2, 4);
    expect(de).toContain("2 von 4 Mitgliedern");
    expect(de).toContain("Teile den Einladungslink deines Teams");
    expect(de).not.toMatch(/\{\w+\}/); // alle Platzhalter ersetzt
    const en = translate("en", "team.pflicht.zuKlein", { ist: 2, soll: 4 });
    expect(en).toContain("2 of 4 members");
    expect(en).toContain("invite link");
    expect(translate("de", "team.pflicht.keinTeam")).toContain("Gründe eins oder öffne den Einladungslink");
  });
});

describe("Team-Pflicht: registerTeam", () => {
  it("prüft die Mindestzahl NACH den bisherigen Prüfungen und VOR dem Anlegen (nur neue Anmeldungen)", () => {
    const aufruf = regTeam.indexOf("requireTeamVollstaendig(teamId, MIN_PLAYERS_PER_TEAM, tx)");
    expect(aufruf).toBeGreaterThan(0);
    for (const frueher of ["TOKEN_UNGUELTIG_TEXT", "requireOpen(t)", "isTeamAdmin(tx, userId, teamId)", "Das Turnier ist voll.", "Euer Team ist schon angemeldet.", "Du bist schon in einem anderen Team dieses Turniers."]) {
      expect(regTeam.indexOf(frueher), frueher).toBeGreaterThan(-1);
      expect(regTeam.indexOf(frueher), `${frueher} steht vor der Mindestzahl`).toBeLessThan(aufruf);
    }
    expect(regTeam.indexOf("tx.insert(tournamentTeams)")).toBeGreaterThan(aufruf);
  });
  it("die Mindestzahl ist die geteilte Konstante, keine zweite Zahl", () => {
    expect(regTeam).toContain("MIN_PLAYERS_PER_TEAM");
    expect(regTeam).not.toMatch(/\b(members|Mitglieder)\s*[<>]=?\s*\d/);
  });
});
