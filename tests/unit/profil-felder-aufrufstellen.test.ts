import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { maskiereJeSeite } from "@/lib/profil-felder";

// Jede Stelle, die Profilfelder an Seiten liefert, muss maskieren (Gegenprobe: ohne die Maske wird dieser Test rot). Die Wirkung je Rolle prüft tests/integration/profil-felder-seiten.test.ts.
const src = (p: string) => readFileSync(p, "utf8");
describe("Aufrufstellen der Profilsicht-Maske", () => {
  it.each([
    ["src/server/profiles.ts", /members: maskiereGruppe\(list,/],
    ["src/server/lobby.ts", /maskiereJeSeite\(rows, feldBetrachter, kaderIds\)/],
    ["src/server/lobby.ts", /\[match\.homeId\]: maskiereGruppe\(kaderRoh\[match\.homeId\], feldBetrachter\)/],
    ["src/server/lobby.ts", /\[match\.awayId\]: maskiereGruppe\(kaderRoh\[match\.awayId\], feldBetrachter\)/],
    ["src/components/BoardSection.tsx", /boardFuerAngemeldete\(cut,/],
    ["src/app/suche/[id]/page.tsx", /teamRosterFuer\(request\.teamId,/],
  ])("%s ruft die Maske auf", (datei, muster) => {
    expect(src(datei)).toMatch(muster);
  });
  it("maskierte Zeilen bekommen in den Seiten keinen Profil-Link (felderSichtbar)", () => {
    for (const d of ["src/app/lobby/[id]/LobbyRoster.tsx", "src/app/lobby/[id]/uebersicht/page.tsx", "src/app/suche/[id]/page.tsx", "src/components/LobbyBoard.tsx"]) expect(src(d), d).toMatch(/felderSichtbar|profilOffen/); // Link: nur bei offenem Profil (Entscheid C, strenger als die Feldsicht: offen => felderSichtbar)
    expect(src("src/app/teams/[slug]/page.tsx")).toContain("!m.felderSichtbar");
  });
});

describe("maskiereJeSeite", () => {
  const p = (userId: string, teamId: string | null, profilOffen = false) => ({ userId, teamId, profilOffen, isVerifiedPro: true });
  it("Wartende ohne Team öffnen nichts, weder für sich noch für andere", () => {
    const l = [p("a", "t1"), p("b", "t2"), p("w", null)];
    const sicht = (id: string) => maskiereJeSeite(l, { id, plattformAdmin: false }).map((x) => x.felderSichtbar);
    expect(sicht("w")).toEqual([false, false, true]); // nur das eigene Profil
    expect(sicht("a")).toEqual([true, false, false]); // eigene Seite ja, andere Seite und Wartende nein
  });
  it("Kader öffnet die Seite auch für Mitglieder, die nicht in der Lobby sind", () => {
    const l = [p("a", "t1")];
    expect(maskiereJeSeite(l, { id: "k", plattformAdmin: false }, { t1: ["k"] })[0].felderSichtbar).toBe(true);
  });
});

describe("data-sicht der Lobby-Namen", () => {
  it("trägt die echte Sichtstufe: Angemeldeter ohne Zugriff auf die Felder = name, mit Zugriff = member", async () => {
    const { createElement } = await import("react");
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { ParticipantName } = await import("@/app/lobby/[id]/LobbyRoster");
    const html = (felder: boolean) => renderToStaticMarkup(createElement(ParticipantName, { name: "Alex Müller", sicht: "member", index: 0, felderSichtbar: felder }));
    expect(html(false)).toContain('data-sicht="name"');
    expect(html(true)).toContain('data-sicht="member"');
  });
});
