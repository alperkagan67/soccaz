import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { TopScorers } from "@/app/teams/[slug]/TopScorers";
import { personRef, zeigtProfilfelder } from "@/lib/lobby-namen";
import { guestBoardEntries } from "@/lib/guest-board";
import { commentView } from "@/lib/comment-sicht";

vi.mock("@/server/account-actions", () => ({ updateProfileAction: async () => ({}), deleteAccountAction: async () => ({}) }));
const { ProfileForm } = await import("@/app/app/einstellungen/ProfileForm");

// Nutzerentscheid 2026-12-04: neue Profile standardmäßig privat; Name bleibt in Listen und Teams sichtbar (ohne Link bei privatem Profil); "In Ranglisten anzeigen" als eigene Einstellung.
describe("personRef: privates Profil", () => {
  it("Angemeldete sehen den Namen, der Link fehlt bei privatem Profil; Standard bleibt mit Link", () => {
    expect(personRef("member", "u1", "Alex Müller", 0, false, true)).toEqual({ key: "u1", label: "Alex Müller", href: "/spieler/u1" });
    expect(personRef("member", "u1", "Alex Müller", 0, false, true).href).toBe("/spieler/u1");
    expect(personRef("member", "u1", "Alex Müller", 0, false, false)).toEqual({ key: "u1", label: "Alex Müller", href: null });
  });
  it("Gäste: nur gast-sichtbare Profile mit Namen und Link, alle anderen nur Initialen ohne Link und ohne Kennung im Schlüssel", () => {
    expect(personRef("guest", "u1", "Alex Müller", 3, true, true)).toEqual({ key: "u1", label: "Alex Müller", href: "/spieler/u1" });
    const g = personRef("guest", "u1", "Alex Müller", 3, false, false);
    expect(g.href).toBeNull();
    expect(g.label).not.toContain("Müller");
    expect(g.key).not.toContain("u1");
  });
});

describe("Torjäger der Teamseite", () => {
  const viewer = { kind: "member" } as never;
  it("privates Profil: Name ohne Link, offenes Profil mit Link", () => {
    const html = renderToStaticMarkup(createElement(TopScorers, { scorers: [{ id: "s1", name: "Offen Person", profilOffen: true, goals: 5 }, { id: "s2", name: "Privat Person", profilOffen: false, goals: 3 }], viewer }));
    expect(html).toContain('href="/spieler/s1"');
    expect(html).not.toContain('href="/spieler/s2"');
    expect(html).toContain("Privat Person");
  });
});

describe("Einstellungen: In Ranglisten anzeigen", () => {
  const form = (inRanglisten: boolean) =>
    renderToStaticMarkup(
      createElement(ProfileForm, { name: "A B", city: "Essen", position: "Angriff", profilePublic: true, inRanglisten, gastSichtbar: false, gastEntschieden: true, bio: null, gamer: { nickname: null, accentColor: null, shirtNumber: null, favoriteClub: null, strongFoot: null } }),
    );
  it("das Kästchen spiegelt den gespeicherten Wert; das Feld wird immer mitgesendet; das 18-Häkchen erscheint erst beim Wieder-Einschalten", () => {
    expect(form(true)).toMatch(/name="inRanglisten"[^>]*checked/);
    expect(form(false)).not.toMatch(/name="inRanglisten"[^>]*checked/);
    expect(form(false)).toContain('name="rankingsFeld"');
    expect(form(true)).not.toContain('data-testid="rang-18"');
    expect(form(false)).not.toContain('data-testid="rang-18"'); // erst nach dem Anklicken (Oberfläche)
  });
});

describe("Verdrahtung", () => {
  it("die Listen reichen profilOffen an personRef; Spieler- und Ranglisten laufen über ranglistenWhere, Mitspieler gesucht über eingerichtetWhere", () => {
    expect(readFileSync("src/app/spieler/page.tsx", "utf8")).toContain("p.gastSichtbar, p.profilOffen");
    expect(readFileSync("src/app/rangliste/page.tsx", "utf8").match(/p\.gastSichtbar, p\.profilOffen/g)).toHaveLength(2);
    const pr = readFileSync("src/server/profiles.ts", "utf8");
    expect(pr.match(/ranglistenWhere\(\)/g)?.length).toBeGreaterThanOrEqual(2);
    expect(readFileSync("src/server/freeplayers.ts", "utf8")).toContain("eingerichtetWhere()");
  });
  it("die Willkommen-Wahl ist Pflicht für alle und nie vorausgewählt; Neukonten sind in der Datenbank standardmäßig privat", () => {
    expect(readFileSync("src/db/schema.ts", "utf8")).toMatch(/profilePublic: boolean\("profile_public"\)\.notNull\(\)\.default\(false\)/);
    expect(readFileSync("drizzle/0068_profil_privat_rangliste.sql", "utf8")).toContain('ALTER COLUMN "profile_public" SET DEFAULT false');
  });
});

describe("Eine Regel für Name, Link und Felder (Review C-Fixes F1, F2, F4)", () => {
  it("Hallenbetreiber sehen nie einen Namen, auch nicht bei Gäste-Freigabe; Gast nur mit Freigabe; Mitglied Link nur bei offenem Profil", () => {
    const hall = personRef("hall", "u1", "Alex Müller", 2, true, true);
    expect(hall.href).toBeNull();
    expect(hall.label).not.toContain("Müller");
    expect(personRef("guest", "u1", "Alex Müller", 2, true, true)).toEqual({ key: "u1", label: "Alex Müller", href: "/spieler/u1" });
    expect(personRef("guest", "u1", "Alex Müller", 2, false, true).href).toBeNull();
    expect(zeigtProfilfelder("hall", true, true)).toBe(false);
    expect(zeigtProfilfelder("guest", true, true)).toBe(true);
    expect(zeigtProfilfelder("guest", false, true)).toBe(false);
    expect(zeigtProfilfelder("member", false, true)).toBe(true);
    expect(zeigtProfilfelder("member", false, false)).toBe(false);
  });
  it("Gast-Board: Name nur mit Gäste-Freigabe, sonst Initialen ohne Kennung (Gegenprobe)", () => {
    const spieler = (gastSichtbar: boolean) => ({ userId: "geheim-id", name: "Alex Müller", position: null, elo: null, isAdmin: false, privat: false, profilOffen: true, gastSichtbar });
    const eintrag = (g: boolean) => ({ kind: "search", roster: [spieler(g)] }) as never;
    const frei = (guestBoardEntries([eintrag(true)])[0] as unknown as { roster: { name: string; userId: string }[] }).roster[0];
    const privat = (guestBoardEntries([eintrag(false)])[0] as unknown as { roster: { name: string; userId: string }[] }).roster[0];
    const halle = (guestBoardEntries([eintrag(true)], false)[0] as unknown as { roster: { name: string; userId: string }[] }).roster[0];
    expect(halle.name).not.toContain("Müller"); // Hallenbetreiber: nie Namen, auch nicht bei Gäste-Freigabe
    expect(halle.userId).not.toContain("geheim");
    expect(frei.name).toBe("Alex Müller");
    expect(privat.name).not.toContain("Müller");
    expect(privat.userId).not.toContain("geheim");
  });
  it("Kommentarautor: Link nur bei offenem Profil", () => {
    const zeile = (profilOffen: boolean) => ({ id: "c", body: "x", rating: null, createdAt: new Date(), authorId: "a1", authorName: "Alex Müller", profilOffen, mine: false });
    expect(commentView([zeile(true)], "member")[0].href).toBe("/spieler/a1");
    expect(commentView([zeile(false)], "member")[0].href).toBeNull();
  });
});
