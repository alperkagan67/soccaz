import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GameModes } from "@/components/GameModes";
import { LookSpielarten } from "@/components/look/LookSpielarten";
import { MESSAGES, translator, type MessageKey } from "@/lib/i18n";
import { dashboardStand } from "@/lib/my-games";
import { EINSTIEG_ALT, sucheEinstieg } from "@/lib/suche-einstieg";

// Backlog 684: /app auf Englisch: Knöpfe (Spiel suchen/anbieten, Team gründen, Privatspiel anlegen, Aktionen des Stands) und die Spielarten-Karten über Schlüssel; Deutsch wortgleich.
const de = translator("de");
const en = translator("en");
const fmt = (d: Date) => d.toISOString();
const lies = (p: string) => readFileSync(p, "utf8");
const render = (C: unknown, props: Record<string, unknown>) => renderToStaticMarkup(createElement(C as never, props as never));

// Deutsche Wörter, die in der englischen Ausgabe der Karten nicht vorkommen dürfen
const DEUTSCH = ["Teamspiel", "Privatspiel", "Spielarten", "Was möchtest", "Dein Team", "Freundesgruppe", "Offene Spiele", "anlegen", "Mehrere Teams", "Einladungslink", "Eintritt", "Turniere ansehen", "veranstalten", "Spiel suchen", "Spiel anbieten", "Freunde", "bis 16 Teams"];

describe("Schlüssel: DE wortgleich zu vorher, EN anders", () => {
  const erwartet: Record<string, string> = {
    "modes.section": "Spielarten",
    "modes.heading": "Was möchtest du spielen?",
    "modes.team.title": "Teamspiel",
    "modes.team.text": "Dein Team gegen ein anderes Team. Der Captain öffnet eine Lobby, die für alle sichtbar ist, ein anderes Team tritt an.",
    "modes.team.mark": "2 Teams",
    "modes.team.open": "Offene Spiele ansehen",
    "modes.private.title": "Privatspiel",
    "modes.private.text": "Für deine Freundesgruppe: nicht öffentlich, nur per Einladungslink, ohne Rangliste. Dein Team spielt gegen ein anderes Team, die Spieler tragen sich in der Lobby ein.",
    "modes.private.mark": "Freunde",
    "modes.private.create": "Privatspiel anlegen",
    "modes.all.text": "Mehrere Teams, K.-o.-System, Eintritt pro Spieler. Turniere sind privat und laufen über einen Einladungslink des Veranstalters.",
    "modes.all.textFree": "Mehrere Teams, K.-o.-System. Turniere sind privat und laufen über einen Einladungslink des Veranstalters.",
    "modes.all.mark": "4 bis 16 Teams",
    "footer.operators": "Für Hallenbetreiber",
    "stand.act.lobby": "Zur Lobby",
    "stand.act.challenge": "Herausforderung ansehen",
    "stand.act.challenges": "Herausforderungen ansehen ({n})",
  };
  for (const [k, v] of Object.entries(erwartet)) {
    it(k, () => {
      expect(MESSAGES.de[k as MessageKey]).toBe(v);
      expect(MESSAGES.en[k as MessageKey]).toBeTruthy();
      if (!["modes.team.mark"].includes(k)) expect(MESSAGES.en[k as MessageKey]).not.toBe(v);
    });
  }
});

describe("GameModes und LookSpielarten übersetzen alle Texte", () => {
  for (const [name, C] of [["GameModes", GameModes], ["LookSpielarten", LookSpielarten]] as const) {
    for (const aus of [true, false]) {
      it(`${name} EN (Zahlungen ${aus ? "AUS" : "AN"}): kein deutsches Wort`, () => {
        for (const einstieg of [EINSTIEG_ALT, sucheEinstieg(true, true)]) {
          const m = render(C, { signedIn: true, aus, t: en, einstieg }).replace(/<[^>]*>/g, " ");
          for (const w of DEUTSCH) expect(m, `${name} ${w}`).not.toContain(w);
        }
      });
    }
    it(`${name} DE: Wortlaut wie vorher`, () => {
      const m = render(C, { signedIn: true, aus: false, t: de, einstieg: EINSTIEG_ALT });
      const glatt = m.split(String.fromCharCode(160)).join(" ").split(String.fromCharCode(173)).join("");
      for (const w of ["Teamspiel", "Privatspiel anlegen", "Spiel anbieten", "Eintritt pro Spieler.", "Turniere ansehen", "Turnier veranstalten", "Offene Spiele ansehen"]) {
        if (w === "Offene Spiele ansehen" && name === "LookSpielarten") continue; // der Weg zu den offenen Spielen steht im Look schon im Kopf
        expect(glatt, w).toContain(w);
      }
      if (name === "LookSpielarten") expect(glatt).toContain("4 bis 16 Teams");
      expect(render(C, { signedIn: true, aus: false, t: de, einstieg: sucheEinstieg(true, true) })).toContain("Spiel suchen");
    });
  }
  it("EN: Einstieg Spiel anbieten und Spiel suchen übersetzt", () => {
    expect(render(GameModes, { signedIn: true, aus: true, t: en, einstieg: EINSTIEG_ALT })).toContain("Offer a game");
    expect(render(GameModes, { signedIn: true, aus: true, t: en, einstieg: sucheEinstieg(true, true) })).toContain("Find a game");
    expect(render(LookSpielarten, { signedIn: true, aus: true, t: en, einstieg: sucheEinstieg(true, true) })).toContain("Find a game");
  });
  it("EN: Privatspiel anlegen heißt Create a private game, Karte Team game", () => {
    const m = render(GameModes, { signedIn: true, aus: true, t: en, einstieg: EINSTIEG_ALT });
    expect(m).toContain("Create a private game");
    expect(m).toContain("Team game");
  });
});

describe("Aktionen des Stands tragen einen Schlüssel (DE wortgleich)", () => {
  const stand = (o: Parameters<typeof dashboardStand>[0]) => dashboardStand(o, fmt);
  it("Team gründen, Spiel suchen, Zur Lobby", () => {
    const a = stand({ games: [], open: [], teamCount: 0 }).action;
    expect(de(a.key)).toBe(a.label);
    expect(en(a.key)).toBe("Create a team");
    const b = stand({ games: [], open: [], teamCount: 1 }).action;
    expect(de(b.key)).toBe(b.label);
    expect(en(b.key)).toBe("Find a game");
    const c = stand({ games: [], open: [{ id: "o", number: 3, team: "T" }], teamCount: 1 }).action;
    expect(de(c.key)).toBe(c.label);
    expect(en(c.key)).toBe("Go to lobby");
  });
  it("Tabelle: JEDE Aktion aus dashboardStand hat den richtigen Schlüssel (de(key) = label, en(key) = Zieltext)", () => {
    const spiel = { id: "g1", number: 7, home: "Heim", away: "Gast", startsAt: new Date(Date.now() + 5 * 3_600_000), timeOpen: false, phase: "Bereit" };
    const ch = (id: string, h = 48) => ({ id, fromTeam: "A", toTeam: "B", startsAt: new Date(Date.now() + h * 3_600_000), href: `/lobby/${id}`, deadline: new Date(Date.now() + h * 3_600_000) });
    const fall: [string, Parameters<typeof dashboardStand>[0], string, string, string][] = [
      ["nächstes Spiel", { games: [spiel], open: [], teamCount: 1 }, "stand.act.lobby", "Zur Lobby", "Go to lobby"],
      ["offene Lobby", { games: [], open: [{ id: "o", number: 3, team: "T" }], teamCount: 1 }, "stand.act.lobby", "Zur Lobby", "Go to lobby"],
      ["teamlos", { games: [], open: [], teamCount: 0 }, "home.createTeam", "Team gründen", "Create a team"],
      ["mit Team ohne Spiel", { games: [], open: [], teamCount: 2 }, "nav.findGame", "Spiel suchen", "Find a game"],
      ["eine Herausforderung", { games: [], open: [], teamCount: 1, incoming: [ch("x")] }, "stand.act.challenge", "Herausforderung ansehen", "View challenge"],
      ["zwei Herausforderungen", { games: [], open: [], teamCount: 1, incoming: [ch("x"), ch("y", 60)] }, "stand.act.challenges", "Herausforderungen ansehen (2)", "View challenges (2)"],
    ];
    for (const [name, eingabe, key, de0, en0] of fall) {
      const a = stand(eingabe).action;
      expect(a.key, name).toBe(key);
      expect(de(a.key, a.vars), name).toBe(de0);
      expect(a.label, name).toBe(de0);
      expect(en(a.key, a.vars), name).toBe(en0);
    }
    // zweite Zeile (Spiel und Herausforderung gleichzeitig): beide Schlüssel stimmen
    const beide = stand({ games: [spiel], open: [], teamCount: 1, incoming: [ch("x", 72)] });
    expect(beide.action.key).toBe("stand.act.lobby");
    expect(beide.second?.action.key).toBe("stand.act.challenge");
  });
  it("Herausforderung (Einzahl, Mehrzahl mit Zahl)", () => {
    const ch = (id: string) => ({ id, fromTeam: "A", toTeam: "B", startsAt: new Date(Date.now() + 5 * 3_600_000) });
    const eins = stand({ games: [], open: [], teamCount: 1, incoming: [ch("x")] }).action;
    expect(de(eins.key, eins.vars)).toBe(eins.label);
    expect(en(eins.key, eins.vars)).toBe("View challenge");
    const zwei = stand({ games: [], open: [], teamCount: 1, incoming: [ch("x"), ch("y")] }).action;
    expect(de(zwei.key, zwei.vars)).toBe(zwei.label);
    expect(en(zwei.key, zwei.vars)).toBe("View challenges (2)");
  });
});

describe("Quelltext: kein fester deutscher Knopftext mehr", () => {
  it("GameModes und LookSpielarten haben kein festes 'Privatspiel anlegen' / 'Offene Spiele ansehen'", () => {
    for (const f of ["src/components/GameModes.tsx", "src/components/look/LookSpielarten.tsx"]) {
      const s = lies(f);
      expect(s, f).not.toContain(">Privatspiel anlegen<");
      expect(s, f).not.toContain(">Offene Spiele ansehen<");
      expect(s, f).not.toContain("Was möchtest du spielen?");
    }
  });
  it("die Seiten rendern die Aktion über den Schlüssel und 'Team gründen' über home.createTeam", () => {
    for (const f of ["src/app/app/page.tsx", "src/app/app/MeineSpieleLook.tsx", "src/app/app/TurnierDashboard.tsx", "src/app/app/TurnierDashboardLook.tsx"]) {
      const s = lies(f);
      expect(s, f).not.toMatch(/>\s*Team gründen\s*</);
      expect(s, f).toContain("home.createTeam");
    }
    expect(lies("src/app/app/page.tsx")).toContain("stand.action.key");
    expect(lies("src/app/app/MeineSpieleLook.tsx")).toContain("stand.action.key");
  });
  it("LookFuss nutzt für 'Für Hallenbetreiber' den Schlüssel", () => {
    expect(lies("src/components/look/LookFuss.tsx")).not.toContain('"Für Hallenbetreiber"');
    expect(lies("src/components/look/LookFuss.tsx")).toContain("footer.operators");
    const fuss = lies("src/components/look/LookFuss.tsx");
    for (const w of ["titel: \"Entdecken\"", "titel: \"Hilfe\"", "titel: \"Rechtliches\"", "label: \"Hilfe und Kontakt\"", "label: \"Entdecken\""]) expect(fuss, w).not.toContain(w);
    expect(MESSAGES.en["footer.legal"]).toBe("Legal");
    expect(MESSAGES.de["footer.helpContact"]).toBe("Hilfe und Kontakt");
    expect(MESSAGES.de["footer.discover"]).toBe("Entdecken");
  });
});
