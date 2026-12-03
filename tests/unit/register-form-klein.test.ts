import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// T5-Nachtrag (Erstnutzer B7c/B7b): Team zu klein = Karte mit zwei Wegen statt eines Fehlers; Dropdown mit Spielerzahl; Ampelworte der Turnierseite.
vi.mock("@/server/tournament-actions", () => ({ registerTeamAction: async () => ({}) }));

const eins = { id: "t1", name: "Team Eins", slug: "team-eins", spieler: 3 };
const voll = { id: "t2", name: "Team Zwei", slug: "team-zwei", spieler: 4 };

async function zeige(props: Record<string, unknown>) {
  const { RegisterForm } = await import("../../src/app/turniere/[id]/RegisterForm");
  return renderToStaticMarkup(createElement(RegisterForm, { tournamentId: "t", mindest: 4, ...props } as never));
}

describe("RegisterForm: Team zu klein", () => {
  it("3 von 4: Karte mit beiden Wegen, kein Anmelden-Knopf", async () => {
    const html = await zeige({ teams: [eins] });
    expect(html).toContain('data-testid="team-zu-klein"');
    expect(html).toContain("Dein Team hat erst 3 von 4 Spielern.");
    expect(html).toContain('href="/teams/team-eins"');
    expect(html).toContain("Einladungslink deines Teams teilen");
    expect(html).toContain('href="/mitspieler"');
    expect(html).not.toContain("Team anmelden</button>");
  });
  it("Betriebsart nur Turniere (Weg /mitspieler gesperrt): nur der Einladungsweg plus Satz", async () => {
    const html = await zeige({ teams: [eins], mitspielerWeg: false });
    expect(html).toContain('data-testid="team-zu-klein-einladen"');
    expect(html).not.toContain('href="/mitspieler"');
    expect(html).toContain("Bitte lade weitere Spieler ein.");
  });
  it("4 von 4: der Anmelden-Knopf bleibt, keine Karte", async () => {
    const html = await zeige({ teams: [voll] });
    expect(html).toContain("Team anmelden");
    expect(html).not.toContain('data-testid="team-zu-klein"');
  });
  it("mehrere Teams: Dropdown mit Spielerzahl (B7b)", async () => {
    const html = await zeige({ teams: [voll, eins] });
    expect(html).toContain("Team Zwei (4 Spieler)");
    expect(html).toContain("Team Eins (3 Spieler)");
  });
});

describe("Wächter T5-Nachtrag", () => {
  const lies = (p: string) => readFileSync(p, "utf8");
  it("die Betriebsart nur Turniere blendet den Weg Mitspieler aus (gleiche Prüfung wie Navigation und Fußzeile)", () => {
    expect(lies("src/app/turniere/[id]/page.tsx")).toContain('const mitspielerWeg = !(gesperrtFuerNutzer(user) && pfadGesperrt("/mitspieler"));');
  });
  it("registerableTeams: nur die eigenen Admin-Teams des Captains, mit Slug und Spielerzahl", () => {
    const q = lies("src/server/tournaments.ts");
    expect(q).toContain("slug: teams.slug }).from(teams)");
    expect(q).toContain("spieler: await teamMitgliederZahl(x.id)"); // eine Zählfunktion für Dropdown und Prüfung
    expect(q).toMatch(/where\(and\(inArray\(teams\.id, adminTeams\), isNull\(teams\.archivedAt\)\)\)/);
  });
  it("Ampel auf der Turnierseite: eigene Worte, Standard der Spiele-Lobby unverändert", async () => {
    const { PlayerLight, lightLabel } = await import("../../src/components/PlayerLight");
    expect(lightLabel("red", true)).toBe("In der Lobby"); // Wort der Spiele bleibt
    const html = renderToStaticMarkup(createElement(PlayerLight, { light: "red", labels: { red: "Angemeldet", orange: "Team komplett", green: "Bereit" } }));
    expect(html).toContain('title="Angemeldet"');
    expect(html).not.toContain("In der Lobby");
    expect(lies("src/app/turniere/[id]/page.tsx")).toContain('red: "Angemeldet", orange: "Team komplett"');
  });
});

describe("Nits aus der Prüfung von #643", () => {
  it("RegisterForm wählt das erste Team vor, das schon anmelden darf (nicht ein zu kleines davor)", async () => {
    const html = await zeige({ teams: [eins, voll] });
    expect(html).toContain("Team anmelden"); // Karte „zu klein“ erscheint nicht: Team Zwei (4 Spieler) ist vorgewählt
    expect(html).not.toContain('data-testid="team-zu-klein"');
    expect(html).toMatch(/<option value="t2" selected/);
    const nurKlein = await zeige({ teams: [eins] });
    expect(nurKlein).toContain('data-testid="team-zu-klein"'); // kein volles Team: das erste
  });
  it("Privatspiel-Formular (Erfolgszweig) und Veranstalter-Meldung sagen 'Spieler' und 'komplett', nicht 'Mitglieder' und 'bereit'", () => {
    const f = readFileSync("src/app/app/privatspiel/neu/PrivateGameForm.tsx", "utf8");
    expect(f).not.toMatch(/\$\{team\.mitglieder\} Mitglieder|mindestens \$\{mindest\} Mitglieder/);
    expect(f).toContain("Dein Team hat ${team.mitglieder} Spieler und kann das Spiel anlegen.");
    const q = readFileSync("src/server/tournaments.ts", "utf8");
    expect(q).toContain("${bereit} komplett.");
    expect(q).not.toContain("${bereit} bereit.");
  });
});
