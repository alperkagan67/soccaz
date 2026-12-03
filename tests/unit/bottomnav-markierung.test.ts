import { describe, expect, it } from "vitest";
import { aktiverEintrag } from "@/components/BottomNav";

// Backlog 409: genau EINE Markierung je Pfad, in beiden Menüs; Teamspiel bleibt auf /teams, /spieler markiert Profil.
describe("BottomNav: aktiverEintrag", () => {
  const voll: [string, string | null][] = [
    ["/", null],
    ["/teams", "teamGame"],
    ["/teams/fc-test", "teamGame"],
    ["/app/teams/neu", "teamGame"],
    ["/matchmaking", "teamGame"],
    ["/lobby/abc", "teamGame"],
    ["/spieler", "profile"],
    ["/spieler/123", "profile"],
    ["/app", "profile"],
    ["/app/einstellungen", "profile"],
    ["/app/benachrichtigungen", "profile"],
    ["/app/privatspiel/neu", "privateGame"],
    ["/einladung/abcdefghijklmnopqrstuv", "privateGame"],
    ["/turniere", "tournaments"],
    ["/turniere/xyz", "tournaments"],
    ["/app/turniere/neu", "tournaments"],
    ["/suche", "findGame"],
    ["/suche/abc", "findGame"],
    ["/app/suche/neu", "findGame"],
    ["/hilfe", null],
    ["/teamsx", null], // kein Präfix-Zufallstreffer
  ];
  for (const [pfad, soll] of voll) it(`volles Menü: ${pfad} -> ${soll ?? "keiner"}`, () => expect(aktiverEintrag(pfad, false)).toBe(soll));

  const turnier: [string, string | null][] = [
    ["/turniere", "tournaments"],
    ["/app/turniere/neu", "tournaments"],
    ["/spiele/abc", "tournaments"],
    ["/teams", "teams"],
    ["/teams/fc-test", "teams"],
    ["/app/teams/neu", "teams"],
    ["/spieler", "profile"],
    ["/spieler/1", "profile"],
    ["/app", "profile"],
    ["/app/einstellungen", "profile"],
    ["/hilfe", "help"],
    ["/", null],
  ];
  for (const [pfad, soll] of turnier) it(`Turnier-Menü: ${pfad} -> ${soll ?? "keiner"}`, () => expect(aktiverEintrag(pfad, true)).toBe(soll));

  it("nie zwei Markierungen: die Funktion liefert höchstens einen Wert (Rückgabe ist ein einzelner Eintrag)", () => {
    for (const [pfad] of [...voll, ...turnier]) expect([null, "teamGame", "privateGame", "tournaments", "profile", "findGame", "teams", "help"]).toContain(aktiverEintrag(pfad, false));
  });
});
