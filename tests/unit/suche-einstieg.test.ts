import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { EINSTIEG_ALT, einstiegPfad, findGameHref, matchmakingZiel, sucheEinstieg } from "@/lib/suche-einstieg";
import { CITIES } from "@/lib/validation";

// Backlog 422, Schritt 1: ein Helfer für Text und Ziel aller Einstiege. Schalter AUS = wie bisher.
describe("Einstieg Spiel suchen", () => {
  it("Schalter AUS: Spiel anbieten auf /matchmaking, egal ob angemeldet", () => {
    expect(sucheEinstieg(false, true)).toEqual({ href: "/matchmaking", label: "Spiel anbieten" });
    expect(sucheEinstieg(false, false)).toEqual(EINSTIEG_ALT);
  });
  it("Schalter AN: Spiel suchen im Assistenten; Gäste über die Anmeldung mit Rückkehr", () => {
    expect(sucheEinstieg(true, true)).toEqual({ href: "/app/suche/neu", label: "Spiel suchen" });
    const gast = sucheEinstieg(true, false);
    expect(gast.label).toBe("Spiel suchen");
    expect(gast.href).toBe("/anmelden?next=%2Fapp%2Fsuche%2Fneu");
  });
  it("die Bereichssperre prüft den Pfad, nicht den Anmeldeumweg", () => {
    expect(einstiegPfad(sucheEinstieg(true, false))).toBe("/app/suche/neu");
    expect(einstiegPfad(sucheEinstieg(true, true))).toBe("/app/suche/neu");
    expect(einstiegPfad(sucheEinstieg(false, true))).toBe("/matchmaking");
  });
});

describe("Einstieg Spiel suchen: Schalter AUS bleibt an jeder Stelle der alte Weg (Wächter)", () => {
  const lies = (p: string) => readFileSync(p, "utf8");
  it("jede umgehängte Stelle nimmt Text und Ziel aus dem Helfer; ohne Schalter liefert er die alten Werte", () => {
    for (const p of ["src/components/GameModes.tsx", "src/app/suche/page.tsx", "src/app/teams/[slug]/page.tsx", "src/app/manifest.ts", "src/app/app/page.tsx", "src/components/Footer.tsx", "src/app/StartLook.tsx", "src/components/look/LookSpielarten.tsx", "src/components/look/LookFuss.tsx", "src/app/app/MeineSpieleLook.tsx"]) {
      expect(lies(p), p).toMatch(/suche-einstieg/);
      expect(lies(p), `${p}: kein fester Weg zu /matchmaking mehr`).not.toMatch(/href="\/matchmaking"/);
    }
    expect(lies("src/components/GameModes.tsx")).toContain("einstieg = EINSTIEG_ALT");
    expect(lies("src/components/Footer.tsx")).toContain('assistentAn ? einstieg.label : t("footer.matchmaking")');
  });
  it("die Bereichssperre gilt für den neuen Pfad wie für den alten (Footer)", () => {
    expect(lies("src/components/Footer.tsx")).toContain("show(einstiegPfad(einstieg))");
  });
});

describe("Backlog 422 Schritt 2: wohin /matchmaking führt (Schalter AN)", () => {
  it("ohne Filter in den Assistenten; mit Stadt und/oder Dauer auf die Liste, Parameter übersetzt", () => {
    expect(matchmakingZiel({}, CITIES)).toBe("/app/suche/neu");
    expect(matchmakingZiel({ city: "Essen" }, CITIES)).toBe("/suche?city=Essen&art=suche");
    expect(matchmakingZiel({ dauer: "90" }, CITIES)).toBe("/suche?durationMin=90&art=suche");
    expect(matchmakingZiel({ city: "Essen", dauer: "60" }, CITIES)).toBe("/suche?city=Essen&durationMin=60&art=suche");
    expect(matchmakingZiel({ city: ["Essen", "Bochum"] }, CITIES)).toBe("/suche?city=Essen&art=suche");
  });
  it("unbekannte oder fremde Werte kommen nie mit (kein frei gewähltes Ziel)", () => {
    expect(matchmakingZiel({ city: "https://boese.test", dauer: "999" }, CITIES)).toBe("/app/suche/neu");
    expect(matchmakingZiel({ city: "Essen&x=1", dauer: "60;x" }, CITIES)).toBe("/app/suche/neu");
  });
  it("Wächter: die Weiterleitung steht in der Seite nur hinter dem Schalter; AUS bleibt die Seite wie heute (Formular, Liste, Abbrechen)", () => {
    const q = readFileSync("src/app/matchmaking/page.tsx", "utf8");
    expect(q).toContain("if (await sucheAssistentAn()) redirect(matchmakingZiel(sp, CITIES));");
    for (const teil of ["data-testid=\"my-queue\"", "page.matchmaking.cancel", "<QueueForm", "<OpenSearches", "id=\"offen\""]) expect(q, teil).toContain(teil);
  });
  it("die Warteschlangen-Karten und der Anmelden-Weg zeigen auf die Liste (/suche#offen), nicht mehr auf /matchmaking#offen; die Liste hat den Anker", () => {
    for (const f of ["src/components/LobbyBoard.tsx", "src/components/OpenSearches.tsx"]) expect(readFileSync(f, "utf8"), f).not.toContain("/matchmaking#offen");
    expect(readFileSync("src/components/LobbyBoard.tsx", "utf8")).toContain("/suche#offen");
    expect(readFileSync("src/app/suche/page.tsx", "utf8")).toContain("id=\"offen\"");
  });
  it("die eigene offene Lobby bleibt erreichbar und abbrechbar: Meine Spiele verlinkt auf lobby/offen, dort steht Lobby schließen (Erstnutzer B6)", () => {
    expect(readFileSync("src/app/app/page.tsx", "utf8")).toContain("/lobby/offen/");
    const offen = readFileSync("src/app/lobby/offen/[entryId]/page.tsx", "utf8");
    expect(offen).toContain("Lobby schließen");
    expect(offen).toContain('thenGo={assistentAn ? "/app?lobby=geschlossen" : "/matchmaking"}'); // AUS unverändert, AN: Übersicht statt Assistent
    expect(readFileSync("src/app/app/page.tsx", "utf8")).toContain('sp.lobby === "geschlossen"');
  });
});

describe("Mittelknopf Spiel suchen der unteren Leiste (Erstnutzer B4)", () => {
  it("AUS: wie bisher die Liste /suche; AN: der Assistent, Gäste über die Anmeldung mit Rückkehr", () => {
    expect(findGameHref(false, true)).toBe("/suche");
    expect(findGameHref(false, false)).toBe("/suche");
    expect(findGameHref(true, true)).toBe("/app/suche/neu");
    expect(findGameHref(true, false)).toBe("/anmelden?next=%2Fapp%2Fsuche%2Fneu");
  });
  it("Wächter: die Leiste nimmt das Ziel als Prop (Standard /suche), das Layout reicht es durch; das Teamspiel-Ziel bleibt /matchmaking (Schritt 3)", () => {
    const nav = readFileSync("src/components/BottomNav.tsx", "utf8");
    expect(nav).toContain('findHref = "/suche"');
    expect(nav).toContain("href={findHref}");
    expect(nav).toContain('{ href: "/matchmaking", label: "teamGame"');
    expect(readFileSync("src/app/layout.tsx", "utf8")).toContain("findHref={findGameHref(await sucheAssistentAn(), Boolean(user))}");
  });
  it("Startseite ohne offene Spiele: bei AN „ausschreibt“, bei AUS bleibt der bisherige Satz (de und en vorhanden)", () => {
    expect(readFileSync("src/app/StartLook.tsx", "utf8")).toContain('einstieg.label === EINSTIEG_ALT.label ? "home.noRequests" : "home.noRequestsSuche"');
    expect(readFileSync("src/lib/i18n.ts", "utf8").match(/"home.noRequestsSuche"/g)).toHaveLength(2);
  });
});
