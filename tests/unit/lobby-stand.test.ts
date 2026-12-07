import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { lobbyStand, type LobbyStandInput } from "@/lib/lobby-stand";

// 013 M3 PR 5a: "Dein Stand" und die EINE Hauptaktion je Rolle und Zustand (AC-30). Zustand-Matrix wie bei den Zahlungstexten: Gratis/AUS, Pause, Altspiel (alle ohne Kartenmodell), Preis 0, Dritter.
const basis: LobbyStandInput = {
  signedIn: true, status: "lobby", active: true, planning: false, challengePending: false, challengeRole: "viewer",
  participant: true, hasTeam: true, ready: false, canJoin: false, canJoinAsSubstitute: false, teamFull: false,
  cardOn: false, cardReady: false, chargeFailure: null, minReady: 4, finalTeam: null,
};
const mit = (o: Partial<LobbyStandInput>) => lobbyStand({ ...basis, ...o });

describe("lobbyStand: Hauptaktion je Rolle", () => {
  it("Gast: Anmelden", () => expect(mit({ signedIn: false, participant: false }).aktion).toBe("anmelden"));
  it("Angemeldet, nicht dabei: Beitreten, sonst Ersatzspieler, sonst keine", () => {
    expect(mit({ participant: false, canJoin: true }).aktion).toBe("beitreten");
    expect(mit({ participant: false, canJoinAsSubstitute: true }).aktion).toBe("ersatz");
    expect(mit({ participant: false, teamFull: true }).aktion).toBeNull();
    expect(mit({ participant: false }).aktion).toBeNull();
  });
  it("Teilnehmer nicht bereit: ohne Kartenmodell Bereit; im Kartenmodell erst Karte, danach Bereit", () => {
    expect(mit({}).aktion).toBe("bereit");
    expect(mit({ cardOn: true, cardReady: false }).aktion).toBe("karte");
    expect(mit({ cardOn: true, cardReady: true }).aktion).toBe("bereit");
  });
  it("Planung (Uhrzeit, Halle) und Herausforderung: nur Captains handeln, Teilnehmer ohne Hauptaktion; das herausgeforderte Team nimmt an", () => {
    expect(mit({ planning: true }).aktion).toBeNull();
    expect(mit({ challengePending: true, challengeRole: "target", participant: false }).aktion).toBe("annehmen");
    expect(mit({ challengePending: true, challengeRole: "challenger", participant: false }).aktion).toBeNull();
  });
  it("Captain: Letzte Bestätigung erst bei komplett bereitem Team, auch ohne selbst in der Lobby zu stehen; danach keine Aktion", () => {
    expect(mit({ ready: true, finalTeam: { confirmed: false, complete: true } }).aktion).toBe("final");
    expect(mit({ participant: false, finalTeam: { confirmed: false, complete: true } }).aktion).toBe("final");
    expect(mit({ ready: true, finalTeam: { confirmed: false, complete: false } }).aktion).toBeNull();
    expect(mit({ ready: true, finalTeam: { confirmed: true, complete: true } }).aktion).toBeNull();
    // Backlog 233 (R-T409): Preis offen im Kartenmodell: keine Hauptaktion "final", Dein Stand nennt den Grund; mit bekanntem Preis wie bisher
    const offen = mit({ cardOn: true, priceOpen: true, ready: true, finalTeam: { confirmed: false, complete: true } });
    expect(offen.aktion).toBeNull();
    expect(offen.zeile).toContain("Der Preis steht noch nicht fest");
    expect(mit({ participant: false, cardOn: true, priceOpen: true, finalTeam: { confirmed: false, complete: true } }).aktion).toBeNull(); // auch der Captain ohne eigenen Platz
    expect(mit({ cardOn: true, priceOpen: false, ready: true, finalTeam: { confirmed: false, complete: true } }).aktion).toBe("final");
  });
  it("Abgesagt: keine Aktion; vorbei: Zur Spielseite; eigener Abbuchungsfehler: EIN Schritt je Fall (5b)", () => {
    expect(mit({ status: "cancelled", active: false }).aktion).toBeNull();
    expect(mit({ status: "played", active: false }).aktion).toBe("spielseite");
    expect(mit({ cardOn: true, chargeFailure: "abgelaufen" }).aktion).toBeNull(); // nichts zu tun, das Spiel wird abgesagt
    expect(mit({ cardOn: true, chargeFailure: "freigabe" }).aktion).toBe("freigeben");
    expect(mit({ cardOn: true, chargeFailure: "karte" }).aktion).toBe("karte");
  });
});

describe("lobbyStand: Zeile ohne Rechtsfolge, in jedem Zustand der Matrix", () => {
  const zustaende: [string, Partial<LobbyStandInput>][] = [
    ["Gratis (Zahlungen AUS)", { cardOn: false }],
    ["Pause (Karte AUS)", { cardOn: false, ready: true }],
    ["Altspiel (kein Kartenmodell)", { cardOn: false, finalTeam: { confirmed: false, complete: false } }],
    ["Preis 0 im Kartenmodell", { cardOn: true, cardReady: true }],
    ["Karte fehlt", { cardOn: true, cardReady: false }],
    ["Dritter (nicht dabei)", { participant: false, canJoin: true }],
    ["Gast", { signedIn: false, participant: false }],
    ["Captain komplett", { ready: true, finalTeam: { confirmed: false, complete: true } }],
    ["Captain bestätigt", { ready: true, finalTeam: { confirmed: true, complete: true } }],
    ["Fehlerzustand abgelaufen", { cardOn: true, chargeFailure: "abgelaufen" }],
    ["Fehlerzustand Freigabe", { cardOn: true, chargeFailure: "freigabe" }],
    ["Fehlerzustand Karte", { cardOn: true, chargeFailure: "karte" }],
  ];
  for (const [name, o] of zustaende) {
    it(name, () => {
      const r = mit(o);
      expect(r.zeile.length).toBeGreaterThan(10);
      expect(r.zeile).not.toMatch(/zahlungspflichtig|abgebucht|€|Euro|kostenpflichtig|Preis steht/i); // Preis- und Zusagetexte nur aus zahlungspflicht-texte.ts
    });
  }
});

describe("lobbyStand: Privatspiel mit Halle (Vertrag 011 AC-16, AC-19)", () => {
  const privat = { planning: true, privat: true, isCaptain: true, participant: true } as const;
  it("Anfrage läuft: 'Die Halle muss noch zusagen.', kein Veto-Wort, keine Aktion", () => {
    const z = lobbyStand({ ...basis, ...privat, planningPhase: "hallen" });
    expect(z).toEqual({ zeile: "Die Halle muss noch zusagen.", aktion: null });
    expect(z.zeile).not.toMatch(/bann|streich|Veto|Captains/i);
  });
  it("Halle hat nicht zugesagt: Veranstalter wird ins Feld unten geführt, andere Teilnehmer erfahren, wer wählt", () => {
    expect(lobbyStand({ ...basis, ...privat, planningPhase: null })).toEqual({ zeile: "Die Halle hat nicht zugesagt: Wähle im Feld unten Halle oder Termin neu.", aktion: null });
    const z = lobbyStand({ ...basis, ...privat, isCaptain: false, planningPhase: null });
    expect(z.zeile).toBe("Die Halle hat nicht zugesagt. Der Veranstalter wählt Halle oder Termin neu.");
    expect(z.zeile).not.toMatch(/Bereit machen kannst du danach|Captains wählen/);
  });
  it("Teamspiele unverändert", () => {
    expect(lobbyStand({ ...basis, planning: true, isCaptain: true, planningPhase: "hallen" }).zeile).toBe("Die Hallen werden angefragt. Danach streicht ihr abwechselnd Hallen.");
  });
});

describe("lobbyStand: Bezahlung pausiert (Backlog 361)", () => {
  it("nicht bereit: kein „bereit machen“, sondern warten, und keine Hauptaktion", () => {
    expect(mit({ pausiert: true })).toEqual({ zeile: "Du bist dabei, aber noch nicht bereit. Nächster Schritt: warten, bis die Bezahlung wieder läuft.", aktion: null });
    expect(mit({ pausiert: true, cardOn: true, cardReady: false }).aktion).toBeNull();
  });
  it("Captain mit komplett bereitem Team: keine Letzte Bestätigung ankündigen", () => {
    const komplett = { ready: true, finalTeam: { confirmed: false, complete: true } };
    expect(mit(komplett).aktion).toBe("final");
    expect(mit({ ...komplett, pausiert: true })).toEqual({ zeile: "Dein Team ist komplett bereit. Nächster Schritt: warten, bis die Bezahlung wieder läuft.", aktion: null });
  });
  it("schon bereit oder nicht dabei: wie ohne Pause", () => {
    expect(mit({ pausiert: true, ready: true })).toEqual(mit({ ready: true }));
    expect(mit({ pausiert: true, participant: false, canJoin: true })).toEqual(mit({ participant: false, canJoin: true }));
  });
});

describe("lobbyStand: schon bereit, wer bestätigt (Erstnutzer 361/363)", () => {
  it("Captain: du bestätigst das Spiel", () => {
    expect(mit({ ready: true, finalTeam: { confirmed: false, complete: false } }).zeile).toBe("Du bist bereit. Du bestätigst das Spiel, sobald dein Team komplett bereit ist (mindestens 4 Spieler).");
  });
  it("Spieler: dein Captain bestätigt das Spiel", () => {
    expect(mit({ ready: true }).zeile).toBe("Du bist bereit. Dein Captain bestätigt das Spiel, sobald dein Team komplett bereit ist (mindestens 4 Spieler).");
  });
});

describe("lobbyStand: nach der Bestätigung (Review 361)", () => {
  const BEIDE = "Beide Captains haben bestätigt. Wir warten auf den Abschluss.";
  it("Spieler, der eigene Captain hat schon bestätigt: nicht mehr „bestätigt das Spiel, sobald“", () => {
    expect(mit({ ready: true, eigenesTeamBestaetigt: true }).zeile).toBe("Dein Captain hat bestätigt. Wir warten auf den Captain des anderen Teams.");
  });
  it("beide haben bestätigt: Spieler und Captain warten nicht mehr auf einen Captain", () => {
    expect(mit({ ready: true, eigenesTeamBestaetigt: true, beideBestaetigt: true }).zeile).toBe(BEIDE);
    expect(mit({ ready: true, eigenesTeamBestaetigt: true, beideBestaetigt: true, finalTeam: { confirmed: true, complete: true } }).zeile).toBe(BEIDE);
  });
  it("Wächter: die Seite reicht den Stand des eigenen Teams durch", () => {
    const seite = readFileSync("src/app/lobby/[id]/page.tsx", "utf8");
    expect(seite).toContain("eigenesTeamBestaetigt: finalTeams.some((t) => t.id === v.participant?.teamId && t.confirmed),");
    expect(seite).toContain("beideBestaetigt: finalTeams.every((t) => t.confirmed),");
  });
});

describe("lobbyStand: Halle fehlt, Dein Stand folgt der Schrittanzeige (Backlog 542)", () => {
  const ohne = { halleFehlt: true, cardOn: true, cardReady: false, karteVorab: true } as const;
  it("Captain: Spielort festlegen ist der nächste Schritt, nicht die Karte; auch wenn er schon bereit ist", () => {
    const erwartet = { zeile: "Nächster Schritt: Spielort festlegen.", aktion: "spielort" };
    expect(mit({ ...ohne, darfOrtSetzen: true })).toEqual(erwartet);
    expect(mit({ ...ohne, darfOrtSetzen: true, cardReady: true, ready: true })).toEqual(erwartet);
    expect(mit({ ...ohne, darfOrtSetzen: true, cardOn: false, karteVorab: false })).toEqual(erwartet);
  });
  it("Spieler, Zahlungen AN und Preis über 0: Captains legen fest, Karte bleibt möglich", () => {
    expect(mit(ohne)).toEqual({ zeile: "Die Captains legen den Spielort fest. Du kannst schon deine Karte hinterlegen.", aktion: "karte" });
  });
  it("Spieler, Zahlungen AUS oder Preis 0: kein Wort zur Karte", () => {
    expect(mit({ halleFehlt: true, cardOn: false, karteVorab: false })).toEqual({ zeile: "Die Captains legen den Spielort fest.", aktion: "bereit" });
    expect(mit({ halleFehlt: true, cardOn: false, karteVorab: false, ready: true })).toEqual({ zeile: "Die Captains legen den Spielort fest.", aktion: null });
  });
  it("Spieler mit hinterlegter Karte oder offenem Preis: kein Kartensatz", () => {
    expect(mit({ ...ohne, cardReady: true })).toEqual({ zeile: "Die Captains legen den Spielort fest.", aktion: "bereit" });
    expect(mit({ ...ohne, karteVorab: false })).toEqual({ zeile: "Die Captains legen den Spielort fest.", aktion: "karte" });
  });
  it("Vorrang: Spielort vor der Letzten Bestätigung (569); fehlgeschlagene Abbuchung, nicht eingeteilt; mit Halle alles wie bisher", () => {
    expect(mit({ ...ohne, darfOrtSetzen: true, ready: true, cardReady: true, finalTeam: { confirmed: false, complete: true } }).aktion).toBe("spielort");
    expect(mit({ ...ohne, darfOrtSetzen: true, chargeFailure: "karte" }).aktion).toBe("karte");
    expect(mit({ ...ohne, halleFehlt: false, darfOrtSetzen: true }).zeile).toBe("Du bist dabei, aber noch nicht bereit. Nächster Schritt: Karte hinterlegen.");
  });
  it("Captain ohne Platz oder nicht eingeteilt, Halle fehlt: Spielort festlegen", () => {
    const erwartet = { zeile: "Nächster Schritt: Spielort festlegen.", aktion: "spielort" };
    const captain = { ...ohne, darfOrtSetzen: true } as const;
    expect(mit({ ...captain, participant: false, canJoin: true })).toEqual(erwartet);
    expect(mit({ ...captain, participant: false, canJoinAsSubstitute: true })).toEqual(erwartet);
    expect(mit({ ...captain, participant: false, teamFull: true })).toEqual(erwartet);
    expect(mit({ ...captain, participant: false })).toEqual(erwartet);
    expect(mit({ ...captain, hasTeam: false })).toEqual(erwartet);
  });
  it("Ohne Ortsrecht bleiben Beitreten und Zuweisung wie bisher", () => {
    expect(mit({ ...ohne, participant: false, canJoin: true }).aktion).toBe("beitreten");
    expect(mit({ ...ohne, hasTeam: false }).zeile).toBe("Du bist in der Lobby und wartest auf die Zuweisung durch einen Captain.");
  });
  it("Erstnutzer B1: Wartender nach der Abbuchung liest NICHT zugleich Zuweisung und Feld steht fest", () => {
    const fest = mit({ ...ohne, hasTeam: false, feldFest: true });
    expect(fest.zeile).not.toContain("wartest auf die Zuweisung");
    expect(fest.zeile).toContain("Das Feld steht fest");
    expect(fest.aktion).toBeNull();
    expect(mit({ ...ohne, hasTeam: false, feldFest: false }).zeile).toContain("wartest auf die Zuweisung"); // Gegenprobe: vor der Abbuchung bleibt der Satz
    expect(readFileSync("src/app/lobby/[id]/page.tsx", "utf8")).toContain("feldFest,"); // die Seite reicht den Zustand an lobbyStand
  });
  it("Seite: ohne Halle behaupten Preiszeile und Ansetz-Hinweis keine Halle, das Kartenfeld erfährt davon", () => {
    const seite = readFileSync("src/app/lobby/[id]/page.tsx", "utf8");
    expect(seite).toContain('{match.venueName || match.venueText ? "Halle" : "Preis für"} {match.durationMin} Minuten:');
    expect(seite).toContain('Das Spiel ist angesetzt{match.venueName || match.venueText ? " und die Halle wird gebucht" : ""}, sobald');
    expect(seite).toContain("halleFehlt={!hatSpielort(match)}");
  });
  it("Seite: dieselbe Hallen-Regel wie die Schrittanzeige, Karte nur aus istZahlungspflichtig, Knopf führt zum Spielort-Feld (beide Ansichten)", () => {
    const seite = readFileSync("src/app/lobby/[id]/page.tsx", "utf8");
    expect(seite).toContain("halleFehlt: active && !open && !hatSpielort(match),");
    expect(seite).toContain("halleOffen={!hatSpielort(match)}");
    expect(seite).toContain("darfOrtSetzen: v.canManage,");
    expect(seite).toContain("karteVorab: istZahlungspflichtig(cardOn, payments.priceCents),");
    expect(seite).toContain('<a href="#venue" className="btn btn-primary w-full sm:w-auto" data-testid="lobby-stand-spielort">');
    expect(readFileSync("src/app/lobby/[id]/LobbyLook.tsx", "utf8")).toContain('aktion === "spielort" ? { label: "Spielort festlegen", href: "#venue"');
  });
});

describe("lobbyStand: Halle fehlt und Bezahlung pausiert (Spielort hat Vorrang)", () => {
  const ORT = { zeile: "Nächster Schritt: Spielort festlegen.", aktion: "spielort" };
  it("wer den Ort festlegen darf: Spielort, auch vor der Letzten Bestätigung", () => {
    const captain = { halleFehlt: true, darfOrtSetzen: true, pausiert: true, bereitGesperrt: true } as const;
    expect(mit(captain)).toEqual(ORT);
    expect(mit({ ...captain, ready: true, finalTeam: { confirmed: false, complete: true } })).toEqual(ORT);
  });
  it("ohne Ortsrecht: Captains legen fest, kein gesperrter Knopf als Hauptaktion", () => {
    expect(mit({ halleFehlt: true, pausiert: true, bereitGesperrt: true })).toEqual({ zeile: "Die Captains legen den Spielort fest.", aktion: null });
    expect(mit({ halleFehlt: true, bereitGesperrt: true }).aktion).toBeNull();
  });
});

describe("lobbyStand: Vorrang des Spielorts, einzeln je Bedingung (Review 361)", () => {
  const ORT = { zeile: "Nächster Schritt: Spielort festlegen.", aktion: "spielort" };
  const PAUSE = { zeile: "Dein Team ist komplett bereit. Nächster Schritt: warten, bis die Bezahlung wieder läuft.", aktion: null };
  const komplett = { ready: true, finalTeam: { confirmed: false, complete: true } } as const;
  it("Pause bleibt, wenn die Halle nicht fehlt oder der Betrachter sie nicht festlegen darf", () => {
    expect(mit({ ...komplett, pausiert: true, darfOrtSetzen: true })).toEqual(PAUSE);
    expect(mit({ ...komplett, pausiert: true, halleFehlt: true })).toEqual(PAUSE);
  });
  it("ohne Ortsrecht: schon die Pause allein nimmt die Hauptaktion", () => {
    expect(mit({ halleFehlt: true, pausiert: true }).aktion).toBeNull();
    expect(mit({ halleFehlt: true }).aktion).toBe("bereit"); // Gegenstück ohne Pause
  });
  it("Preis offen und Team komplett: wer den Ort festlegen darf, liest den Spielort; sonst der Preis-Grund", () => {
    expect(mit({ ...komplett, priceOpen: true, halleFehlt: true, darfOrtSetzen: true })).toEqual(ORT);
    for (const rest of [{ halleFehlt: true }, { darfOrtSetzen: true }]) expect(mit({ ...komplett, priceOpen: true, ...rest }).zeile).toContain("Dein Team ist komplett bereit. ");
  });
  it("auch ohne Pause und mit Preis: ohne Spielort keine Letzte Bestätigung, der Server lehnt sie ab (569)", () => {
    expect(mit({ ...komplett, halleFehlt: true, darfOrtSetzen: true })).toEqual(ORT);
    expect(mit({ ...komplett, halleFehlt: false, darfOrtSetzen: true }).aktion).toBe("final");
  });
});
