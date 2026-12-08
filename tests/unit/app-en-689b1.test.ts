import { readdirSync, readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MESSAGES, translator, type MessageKey } from "@/lib/i18n";
import { dashboardStand, groupByKind, matchBadge } from "@/lib/my-games";
import { spielPhaseKey, type SpielPhaseEingabe } from "@/lib/spiel-phase";

// Backlog 689b1: Stand-Zeilen, Zustandswörter, Gruppennamen und Phase der Spiele auf /app in der gewählten Sprache; Deutsch bleibt wortgleich (außer einem Satz, siehe stand.detail.noGame).
const DE_ALT: Record<string, string> = {
  "stand.line.challenged": "Dein Team ist herausgefordert: {from} gegen {to}",
  "stand.detail.challengesMany": "{n} Herausforderungen warten auf eure Antwort.",
  "stand.detail.answerBy": "Antwort bis {when} Uhr",
  "stand.detail.at": "{when} Uhr",
  "stand.line.nextGame": "Nächstes Spiel: #{number} {home} gegen {away}",
  "stand.detail.game": "{when} · {phase}",
  "stand.timeOpen": "Uhrzeit noch offen",
  "stand.line.openLobby": "Eure Lobby #{number} ({team}) ist offen",
  "stand.detail.openLobby": "Sie wartet auf einen Gegner.",
  "stand.line.noTeam": "Du bist noch in keinem Team.",
  "stand.detail.noTeam": "Gründe eins oder öffne den Einladungslink deines Teams.",
  "stand.line.noGame": "Du hast gerade kein Spiel.",
  "stand.detail.noGame": "Such einen Gegner oder nimm eine Anfrage an.",
  "badge.scheduled": "Spiel ist angesetzt",
  "badge.waiting": "Wartet auf Spieler",
  "badge.live": "Läuft",
  "badge.pending": "Ergebnis offen",
  "badge.played": "Gespielt",
  "badge.disputed": "Ergebnis strittig",
  "badge.cancelled": "Abgesagt",
  "kind.team": "Teamspiele",
  "kind.private": "Privatspiele",
  "kind.tournament": "Turniere",
  "phase.challengedAway": "Ihr wurdet herausgefordert: annehmen oder ablehnen",
  "phase.challengedWait": "Wartet auf die Antwort des herausgeforderten Teams",
  "phase.hallNotFreeCaptain": "Halle nicht frei: Halle oder Termin neu wählen",
  "phase.hallDeclined": "Die Halle hat nicht zugesagt",
  "phase.hallMustConfirm": "Die Halle muss noch zusagen",
  "phase.timeCaptain": "Uhrzeit wählen: Der Captain stimmt ab",
  "phase.timeCaptains": "Die Captains wählen die Uhrzeit",
  "phase.hallsAsked": "Die Hallen werden angefragt",
  "phase.vetoCaptain": "Hallenwahl läuft: Der Captain streicht",
  "phase.veto": "Hallenwahl läuft",
  "phase.confirmed": "Spiel ist angesetzt, Halle wird gebucht",
  "phase.readyPay": "Bereit machen und bezahlen",
  "phase.ready": "Bereit machen",
  "myGame.single": "Mein aktuelles Spiel",
  "myGame.many": "Meine aktuellen Spiele",
  "myGame.vs": "VS.",
  "myGame.window": "{from} bis {to} Uhr",
  "myGame.minutes": "{min} Min"
};
// Schlüssel, deren Text in beiden Sprachen gleich ist (nur Platzhalter, Kürzel)
const GLEICH_ERLAUBT = new Set(["myGame.vs", "stand.detail.game"]);
const en = translator("en");
const fmt = (d: Date) => "D" + d.getUTCDate();
const D = (tag: number) => new Date(Date.UTC(2026, 11, tag, 18, 0));

describe("Schlüssel stand.*, badge.*, kind.*, phase.*", () => {
  it("Deutsch wortgleich zu vorher, Englisch vorhanden ohne Umlaut, gleiche Platzhalter", () => {
    const vars = (s: string) => s.split("{").slice(1).map((x) => x.split("}")[0]).sort();
    for (const [k, alt] of Object.entries(DE_ALT)) {
      const d = MESSAGES.de[k as MessageKey];
      const e = MESSAGES.en[k as MessageKey];
      expect(d, k).toBe(alt);
      expect(e?.trim().length, k).toBeGreaterThan(0);
      expect(e, k).not.toMatch(/[äöüß]/);
      if (!GLEICH_ERLAUBT.has(k)) expect(e, `${k}: Englisch ist noch der deutsche Text`).not.toBe(d);
      expect(vars(e), k).toEqual(vars(d));
    }
  });
});

describe("Stand-Zeilen in beiden Sprachen", () => {
  const game = { id: "g1", number: 7, home: "Alpha", away: "Beta", startsAt: D(20), timeOpen: false, phase: "Bereit machen", phaseKey: "phase.ready" as const };
  const ch = { id: "c1", fromTeam: "Alpha", toTeam: "Beta", startsAt: D(21), href: "/lobby/x", deadline: D(21) };
  const now = D(10);
  it("Herausforderung (eine, mehrere) und Spiel", () => {
    const eins = dashboardStand({ games: [], open: [], teamCount: 1, incoming: [ch], now }, fmt, en);
    expect(eins.line).toBe("Your team has been challenged: Alpha vs. Beta");
    expect(eins.detail).toBe("Reply by D21");
    const viele = dashboardStand({ games: [], open: [], teamCount: 1, incoming: [ch, { ...ch, id: "c2" }], now }, fmt, en);
    expect(viele.detail).toBe("2 challenges are waiting for your reply.");
    const spiel = dashboardStand({ games: [game], open: [], teamCount: 1, now }, fmt, en);
    expect(spiel.line).toBe("Next game: #7 Alpha vs. Beta");
    expect(spiel.detail).toBe("D20 · Get ready");
    const offen = dashboardStand({ games: [{ ...game, timeOpen: true }], open: [], teamCount: 1, now }, fmt, en);
    expect(offen.detail).toBe("Time still open · Get ready");
    const de = dashboardStand({ games: [game], open: [], teamCount: 1, now }, fmt);
    expect(de.line).toBe("Nächstes Spiel: #7 Alpha gegen Beta");
    expect(de.detail).toBe("D20 Uhr · Bereit machen");
  });
  it("zweite Zeile, offene Lobby, ohne Team, ohne Spiel", () => {
    const beide = dashboardStand({ games: [{ ...game, startsAt: D(10) }], open: [], teamCount: 1, incoming: [{ ...ch, deadline: D(25), startsAt: D(25) }], now }, fmt, en);
    expect(beide.second?.line).toMatch(/challenged/);
    expect(dashboardStand({ games: [], open: [{ id: "o", number: 3, team: "Alpha" }], teamCount: 1, now }, fmt, en)).toMatchObject({ line: "Your lobby #3 (Alpha) is open", detail: "It is waiting for an opponent." });
    expect(dashboardStand({ games: [], open: [], teamCount: 0, now }, fmt, en)).toMatchObject({ line: "You are not in a team yet.", detail: "Create one or open your team's invitation link." });
    expect(dashboardStand({ games: [], open: [], teamCount: 1, now }, fmt, en)).toMatchObject({ line: "You have no game right now.", detail: "Find an opponent or accept a request." });
  });
});

describe("Zustandswörter und Gruppen", () => {
  const vor = D(30);
  const nach = D(1);
  const jetzt = D(10);
  it("matchBadge in beiden Sprachen für jeden Zweig", () => {
    const faelle: [Parameters<typeof matchBadge>[0], string, string][] = [
      [{ status: "confirmed", startsAt: vor }, "Spiel ist angesetzt", "Game confirmed"],
      [{ status: "lobby", startsAt: vor }, "Wartet auf Spieler", "Waiting for players"],
      [{ status: "played", startsAt: nach }, "Gespielt", "Played"],
      [{ status: "disputed", startsAt: nach }, "Ergebnis strittig", "Result disputed"],
      [{ status: "cancelled", startsAt: nach }, "Abgesagt", "Cancelled"],
    ];
    for (const [row, deText, enText] of faelle) {
      expect(matchBadge(row, jetzt).label).toBe(deText);
      expect(matchBadge(row, jetzt, en).label).toBe(enText);
    }
    expect(matchBadge({ status: "confirmed", startsAt: new Date(jetzt.getTime() - 3_600_000) }, jetzt, en).label).toBe("In progress");
  });
  it("groupByKind: Gruppennamen in beiden Sprachen", () => {
    const rows = [{ kind: "team" as const, startsAt: vor }, { kind: "private" as const, startsAt: vor }, { kind: "tournament" as const, startsAt: vor }];
    expect(groupByKind(rows, jetzt).map((g) => g.label)).toEqual(["Teamspiele", "Privatspiele", "Turniere"]);
    expect(groupByKind(rows, jetzt, en).map((g) => g.label)).toEqual(["Team games", "Private games", "Tournaments"]);
  });
});

describe("Phase eines Spiels (rein, ohne Datenbank)", () => {
  const basis: SpielPhaseEingabe = { challengeStatus: null, awayAdmin: false, kind: "team", schedulingOpen: false, vetoStatus: null, status: "lobby", captain: false };
  const faelle: [Partial<SpielPhaseEingabe>, boolean, string, string][] = [
    [{ challengeStatus: "pending", awayAdmin: true }, false, "phase.challengedAway", "Ihr wurdet herausgefordert: annehmen oder ablehnen"],
    [{ challengeStatus: "pending" }, false, "phase.challengedWait", "Wartet auf die Antwort des herausgeforderten Teams"],
    [{ kind: "private", schedulingOpen: true, captain: true }, false, "phase.hallNotFreeCaptain", "Halle nicht frei: Halle oder Termin neu wählen"],
    [{ kind: "private", schedulingOpen: true }, false, "phase.hallDeclined", "Die Halle hat nicht zugesagt"],
    [{ kind: "private", vetoStatus: "halls" }, false, "phase.hallMustConfirm", "Die Halle muss noch zusagen"],
    [{ schedulingOpen: true, captain: true }, false, "phase.timeCaptain", "Uhrzeit wählen: Der Captain stimmt ab"],
    [{ schedulingOpen: true }, false, "phase.timeCaptains", "Die Captains wählen die Uhrzeit"],
    [{ vetoStatus: "halls" }, false, "phase.hallsAsked", "Die Hallen werden angefragt"],
    [{ vetoStatus: "running", captain: true }, false, "phase.vetoCaptain", "Hallenwahl läuft: Der Captain streicht"],
    [{ vetoStatus: "running" }, false, "phase.veto", "Hallenwahl läuft"],
    [{ status: "confirmed" }, false, "phase.confirmed", "Spiel ist angesetzt, Halle wird gebucht"],
    [{}, true, "phase.ready", "Bereit machen"],
    [{}, false, "phase.readyPay", "Bereit machen und bezahlen"],
  ];
  for (const [eingabe, aus, schluessel, deText] of faelle) {
    it(deText, () => {
      const key = spielPhaseKey({ ...basis, ...eingabe }, aus);
      expect(key).toBe(schluessel);
      expect(MESSAGES.de[key]).toBe(deText);
      expect(MESSAGES.en[key]).not.toBe(deText);
    });
  }
});

describe("MyGames.tsx (Start, Suche): kein fester deutscher Text", () => {
  it("Parser-Wächter", async () => {
    const { readFileSync } = await import("node:fs");
    const { festerText } = await import("./fester-text");
    expect(festerText(readFileSync("src/components/MyGames.tsx", "utf8"))).toEqual([]);
  });
});

/** Letztes Argument des Aufrufs, der bei `start` (Index des Namens) beginnt (Klammern und Zeichenketten werden mitgezählt). */
function letztesArgument(text: string, start: number): string {
  let i = text.indexOf("(", start);
  let tiefe = 0;
  let aktuell = "";
  const args: string[] = [];
  for (; i < text.length; i++) {
    const z = text[i];
    if (z === "(" || z === "{" || z === "[") tiefe++;
    if (z === ")" || z === "}" || z === "]") tiefe--;
    if (tiefe === 0) break;
    if (z === "," && tiefe === 1) { args.push(aktuell); aktuell = ""; } else if (!(tiefe === 1 && (z === "(" ))) aktuell += z;
  }
  args.push(aktuell);
  return args.map((x) => x.trim()).filter(Boolean).pop() ?? ""; // ein abschließendes Komma zählt nicht
}
const alle = (dir: string): string[] => readdirSync(dir).flatMap((n) => { const p = dir + "/" + n; return statSync(p).isDirectory() ? alle(p) : [p]; });

describe("t kommt an jeder Aufrufstelle an (Backlog 689b1, Review: ein fehlendes t fiel keinem Test auf)", () => {
  const quellen = alle("src").filter((p) => p.endsWith(".ts") || p.endsWith(".tsx")).filter((p) => !p.endsWith("src/lib/my-games.ts"));
  for (const name of ["dashboardStand", "matchBadge", "groupByKind"]) {
    it(name + ": jeder Aufruf außerhalb der Definition übergibt t als letztes Argument", () => {
      let gefunden = 0;
      for (const datei of quellen) {
        const text = readFileSync(datei, "utf8");
        for (let i = text.indexOf(name + "("); i >= 0; i = text.indexOf(name + "(", i + 1)) {
          if (text.slice(Math.max(0, i - 9), i) === "function ") continue;
          gefunden++;
          expect(letztesArgument(text, i), datei + ": " + name).toBe("t");
        }
      }
      expect(gefunden, name + ": mindestens die Aufrufe in page.tsx und MeineSpieleLook.tsx").toBeGreaterThanOrEqual(2);
    });
  }
  it("MyGames.tsx zeigt die Phase über den Schlüssel, nicht den deutschen Satz", () => {
    const q = readFileSync("src/components/MyGames.tsx", "utf8");
    expect(q).toContain("t(g.phaseKey)");
    expect(q).not.toContain("{g.phase}");
  });
  it("Gegenprobe des Lesers: erkennt ein fehlendes t", () => {
    expect(letztesArgument("x = matchBadge(g, now)", 4)).toBe("now");
    expect(letztesArgument("x = matchBadge(g, now, t)", 4)).toBe("t");
    expect(letztesArgument("dashboardStand({ a: f(1, 2), b: [1, 2] }, (d) => g(d, l), t)", 0)).toBe("t");
  });
});
