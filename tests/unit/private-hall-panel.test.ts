import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// Vertrag 011 AC-16, AC-19: Feld "Halle und Termin" des Veranstalters. Struktur als statisches Markup (Server-Aktion und Datenbank werden nicht geladen).
vi.mock("@/server/privategame-actions", () => ({ aenderePrivatspielAction: Object.assign(async () => ({}), { bind: () => async () => ({}) }) }));
vi.mock("@/db", () => ({ db: {} }));
vi.mock("@/server/venues", () => ({ listPublicVenues: async () => [] }));
vi.mock("@/server/venue-access-rules", () => ({ accessHolders: async () => new Map() }));

const { PrivateHallPanel } = await import("@/app/lobby/[id]/PrivateHallPanel");
const { privateHallZustand } = await import("@/app/lobby/[id]/PrivateHallSection");

const hallen = [
  { id: "h1", name: "Halle Mit", city: "Essen", mitZugang: true },
  { id: "h2", name: "Halle Ohne", city: "Essen", mitZugang: false },
];
const panel = (over: Record<string, unknown> = {}) =>
  renderToStaticMarkup(createElement(PrivateHallPanel, { matchId: "m1", zustand: "abgesagt", halleName: "Halle Mit", startsAtInput: "2026-12-10T19:00", min: "2026-12-02T10:00", hallen, aktuelleHalleId: "h1", ...over }));

describe("PrivateHallPanel", () => {
  it("Speichern ist nur nach der Absage der Hauptknopf; sonst ruhig, damit die Lobby genau eine Hauptaktion hat", () => {
    const knopf = (zustand: string) => panel({ zustand }).match(/<button type="submit"[^>]*class="([^"]*)"/)![1];
    expect(knopf("abgesagt")).toContain("btn-primary");
    for (const zustand of ["steht", "angefragt"]) {
      expect(knopf(zustand), zustand).toContain("btn-ghost");
      expect(knopf(zustand), zustand).not.toContain("btn-primary");
    }
  });
  it("abgesagt: klarer Hinweis mit nächstem Schritt in Du-Anrede, Formular offen, Halle vorbelegt, Zugang-Hinweis, keine Sackgasse", () => {
    const m = panel();
    expect(m).toContain('data-zustand="abgesagt"');
    expect(m).toContain("Die Halle hat nicht zugesagt. Wähle hier eine andere Halle oder einen anderen Termin");
    expect(m).toContain("macht sich dein Team wieder bereit");
    expect(m).not.toMatch(/\b(ihr|euer|wählt)\b/i);
    expect(m).toContain('data-testid="private-hall-form"');
    expect(m).toMatch(/<option value="h1" selected/);
    expect(m).toContain('data-testid="private-hall-muss-zusagen"');
    expect(m).toContain('name="startsAt"');
    expect(m).toContain("Halle und Termin speichern");
    expect(m).not.toContain("<details");
  });
  it("Fristen: angefragt nennt die Antwortfrist, abgesagt die Frist für die neue Wahl, je mit dem nächsten Schritt als Knopf zum Formular", () => {
    const a = panel({ zustand: "angefragt", frist: "Mi., 09.12., 19:30 Uhr" });
    expect(a).toContain("Die Halle antwortet bis Mi., 09.12., 19:30 Uhr.");
    expect(a).toMatch(/<a href="#halle-termin"[^>]*>Halle oder Termin ändern<\/a>/);
    const b = panel({ frist: "Mi., 09.12., 19:30 Uhr" });
    expect(b).toContain("Neuen Termin wählen bis Mi., 09.12., 19:30 Uhr.");
    expect(b).toMatch(/<a href="#halle-termin"[^>]*>Neuen Termin wählen<\/a>/);
    for (const m of [a, b]) expect(m).toContain('id="halle-termin"');
    expect(panel({ zustand: "angefragt" })).not.toContain("private-hall-frist"); // ohne Frist keine leere Zeile
    expect(panel({ zustand: "steht", frist: "x" })).not.toContain("private-hall-frist");
  });
  it("angefragt: Status 'muss noch zusagen' und Formular; steht: Änderung hinter 'Halle oder Termin ändern'", () => {
    expect(panel({ zustand: "angefragt" })).toContain("muss noch zusagen");
    const steht = panel({ zustand: "steht" });
    expect(steht).toContain("<details");
    expect(steht).toContain("Halle oder Termin ändern");
    expect(steht).not.toContain("Die Halle hat nicht zugesagt");
  });
  it("Halle ohne Zugang gewählt: kein Zusage-Hinweis; ohne Halle: kein Freitextfeld, Auswahl und Hinweis zur Hallenliste", () => {
    expect(panel({ aktuelleHalleId: "h2" })).not.toContain("private-hall-muss-zusagen");
    const ohne = panel({ aktuelleHalleId: null });
    expect(ohne).not.toContain('name="venueText"');
    expect(ohne).toContain('href="/hallen"');
  });
  it("Zustand: nur Privatspiele in der Lobby; Neuwahl offen = abgesagt, Anfrage läuft = angefragt, sonst steht", () => {
    const base = { kind: "private", status: "lobby", schedulingOpen: false, vetoStatus: "none" } as const;
    expect(privateHallZustand(base)).toBe("steht");
    expect(privateHallZustand({ ...base, schedulingOpen: true })).toBe("abgesagt");
    expect(privateHallZustand({ ...base, vetoStatus: "halls" })).toBe("angefragt");
    expect(privateHallZustand({ ...base, kind: "team" } as never)).toBeNull();
    expect(privateHallZustand({ ...base, status: "cancelled" } as never)).toBeNull();
  });
});
