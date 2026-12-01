import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { offenesZiel, spielLink } from "@/lib/benachrichtigungs-ziel";
import { matchHref } from "@/lib/my-games";
import { NOTIFICATION_TYPES, type NotificationType } from "@/lib/notification-types";
import { pushEingerichtet } from "@/lib/push-eingerichtet";
import { pfadGesperrt } from "@/lib/turnier-only";

// Mitteilungen führen bei TURNIER_ONLY nie in einen gesperrten Bereich; Turnierspiele zeigen auf /spiele/<id>; ohne eingerichteten Push kein Push-Versprechen.
vi.mock("@/db", () => ({ db: {} }));
const ID = "0f6c2c1e-1111-2222-3333-444455556666";
const GESPERRT = [`/lobby/${ID}`, `/lobby/${ID}/uebersicht`, `/lobby/offen/${ID}`, "/halle", "/rangliste", `/suche/${ID}`, `/ligen/${ID}`, "/profitag", `/profitag/${ID}`, "/app/guthaben", "/spiele", "/matchmaking?x=1", "/hallen#a"];
const OFFEN = [`/spiele/${ID}`, `/turniere/${ID}`, `/turniere/${ID}?t=abc`, "/app", "/app/benachrichtigungen", "/teams", "/teams/x", `/spieler/${ID}`, "/hausordnung", "/admin/finanzen"];

const alt = { t: process.env.TURNIER_ONLY };
afterEach(() => {
  if (alt.t === undefined) delete process.env.TURNIER_ONLY;
  else process.env.TURNIER_ONLY = alt.t;
});

describe("notifyUsers: über ALLE Mitteilungstypen mit TURNIER_ONLY=1", () => {
  async function gespeichert(type: NotificationType, url: string) {
    const { notifyUsers } = await import("@/server/notifications");
    const zeilen: { url: string | null }[] = [];
    const exec = { select: () => ({ from: () => ({ where: async () => [] }) }), insert: () => ({ values: async (v: { url: string | null }[]) => void zeilen.push(...v) }) };
    await notifyUsers(["u1"], { type, title: "t", body: "b", url }, exec as never);
    return zeilen[0].url;
  }
  const typen = Object.keys(NOTIFICATION_TYPES) as NotificationType[];

  it("kein gespeicherter Link zeigt in einen gesperrten Bereich; offene Ziele bleiben unverändert", async () => {
    process.env.TURNIER_ONLY = "1";
    expect(typen.length).toBeGreaterThan(15);
    for (const type of typen) {
      for (const url of GESPERRT) expect(await gespeichert(type, url), `${type} ${url}`).toBeNull();
      for (const url of OFFEN) expect(await gespeichert(type, url), `${type} ${url}`).toBe(url);
    }
  });
  it("Betriebsart aus: alle Ziele wie bisher", async () => {
    process.env.TURNIER_ONLY = "0";
    for (const type of typen) for (const url of [...GESPERRT, ...OFFEN]) expect(await gespeichert(type, url), `${type} ${url}`).toBe(url);
  });
});

describe("Ziele für Turnierspiele", () => {
  it("spielLink und matchHref: Turnierspiel auf /spiele/<id>, sonst die Lobby", () => {
    expect(spielLink("tournament", ID)).toBe(`/spiele/${ID}`);
    expect(pfadGesperrt(spielLink("tournament", ID))).toBe(false);
    for (const k of ["team", "private"]) expect(spielLink(k, ID)).toBe(`/lobby/${ID}`);
    const morgen = new Date(Date.now() + 86_400_000);
    expect(matchHref({ id: ID, status: "confirmed", startsAt: morgen, kind: "tournament" })).toBe(`/spiele/${ID}`);
    expect(matchHref({ id: ID, status: "confirmed", startsAt: morgen, kind: "team" })).toBe(`/lobby/${ID}`);
    expect(offenesZiel(null, { TURNIER_ONLY: "1" })).toBeNull();
  });
  it("Erinnerung, Absage und Spielerprofil nutzen spielLink", () => {
    expect(readFileSync("src/server/scheduled.ts", "utf8")).toMatch(/type: "match\.reminder"[^\n]*url: spielLink\(match\.kind, match\.id\)/);
    expect(readFileSync("src/server/lobby.ts", "utf8")).toMatch(/type: "match\.cancelled"[^\n]*url: spielLink\(match\.kind, match\.id\)/);
    expect(readFileSync("src/app/spieler/[id]/page.tsx", "utf8")).toMatch(/spielLink\(m\.kind, m\.matchId\)/);
  });
});

describe("Push nur versprechen, wenn eingerichtet", () => {
  it("pushEingerichtet: öffentlicher UND privater Schlüssel", () => {
    expect(pushEingerichtet({})).toBe(false);
    expect(pushEingerichtet({ NEXT_PUBLIC_VAPID_PUBLIC_KEY: "a" })).toBe(false);
    expect(pushEingerichtet({ VAPID_PRIVATE_KEY: "b" })).toBe(false);
    expect(pushEingerichtet({ NEXT_PUBLIC_VAPID_PUBLIC_KEY: "a", VAPID_PRIVATE_KEY: "b" })).toBe(true);
    expect(pushEingerichtet({ VAPID_PUBLIC_KEY: "a", VAPID_PRIVATE_KEY: "b" })).toBe(true);
  });
  it("Einstellungen: ohne Push kein Häkchen, die gespeicherte Wahl bleibt als verstecktes Feld; mit Push wie bisher", async () => {
    vi.doMock("@/server/actions", () => ({ savePrefsAction: async () => ({}) }));
    const { PrefsForm } = await import("@/app/app/einstellungen/PrefsForm");
    const html = (pushDa: boolean, push: boolean) => renderToStaticMarkup(createElement(PrefsForm, { push, email: true, disabledTypes: [], pushDa }));
    expect(html(false, true)).not.toContain("Push-Nachrichten");
    expect(html(false, true)).toMatch(/type="hidden" name="push" value="on"/);
    expect(html(false, false)).toMatch(/type="hidden" name="push" value="off"/);
    expect(html(true, true)).toContain("Push-Nachrichten auf meinen Geräten");
    expect(html(true, true)).not.toMatch(/type="hidden" name="push"/);
  });
  it("Installationshinweis: Push nur im Zweig mit eingerichtetem Push; das Layout reicht den Stand zur Laufzeit durch", () => {
    const hint = readFileSync("src/components/InstallHint.tsx", "utf8");
    expect(hint).toContain('{push ? "Nur so bekommst du auf dem iPhone Push-Nachrichten." : "So startest du Socaz wie eine App."}');
    expect(hint).toContain('für schnellen Zugriff{push ? " und Push-Nachrichten" : ""}.');
    expect(readFileSync("src/components/InstallHintMitStand.tsx", "utf8")).toMatch(/await connection\(\);\s*\n\s*return <InstallHint push=\{pushEingerichtet\(\)\} \/>;/);
  });
});
