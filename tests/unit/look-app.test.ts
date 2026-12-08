import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

// Paket 3: „Meine Spiele“ (/app) im Look hinter look_start_enabled. AUS = bisheriger Baum, AN = MeineSpieleLook (Turnier-Betrieb: TurnierDashboardLook).
const zustand = vi.hoisted(() => ({ an: false, nurTurnier: false }));
const nutzer = { id: "u1", name: "Murat Kaya", position: "Mittelfeld", city: "Bottrop" };

vi.mock("@/server/suche-assistent", () => ({ sucheAssistentAn: async () => false })); // Schalter AUS: kein Datenbankzugriff im Unit-Test
vi.mock("@/server/look-schalter", () => ({ lookAn: async () => zustand.an }));
vi.mock("@/server/session", () => ({ requireUser: async () => nutzer }));
vi.mock("@/lib/turnier-only", () => ({ gesperrtFuerNutzer: () => zustand.nurTurnier }));
vi.mock("@/server/locale", () => ({ getT: async () => ({ t: (await import("@/lib/i18n")).translator("de") }) })); // Backlog 684: /app liest die Sprache; im Test Deutsch
vi.mock("@/server/zahlungen-aus", () => ({ zahlungenAus: async () => false }));
vi.mock("@/server/lobby", () => ({ myMatches: async () => [] }));
vi.mock("@/server/mygame", () => ({ myCurrent: async () => ({ games: [], open: [] }) }));
vi.mock("@/server/my-games", () => ({ myChargeFailures: async () => [] }));
vi.mock("@/server/requests", () => ({ myChallenges: async () => ({ incoming: [], outgoing: [] }) }));
vi.mock("@/server/teams", () => ({ listMyTeams: async () => [] }));
vi.mock("@/app/app/TurnierDashboard", () => ({ TurnierDashboard: function TurnierDashboard() { return null; } }));
vi.mock("@/app/app/MeineSpieleLook", () => ({ MeineSpieleLook: function MeineSpieleLook() { return null; } }));
vi.mock("@/app/app/TurnierDashboardLook", () => ({ TurnierDashboardLook: function TurnierDashboardLook() { return null; } }));
vi.mock("@/components/look/LookSeite", () => ({ LookSeite: function LookSeite({ children }: { children: ReactNode }) { return children; } }));

import DashboardPage from "@/app/app/page";

const root = path.resolve(__dirname, "../..");
const lesen = (p: string) => readFileSync(path.join(root, p), "utf8");

function namen(knoten: ReactNode, aus: string[] = []): string[] {
  if (!knoten || typeof knoten !== "object") return aus;
  if (Array.isArray(knoten)) {
    knoten.forEach((k) => namen(k, aus));
    return aus;
  }
  const el = knoten as { type?: unknown; props?: { children?: ReactNode } };
  if (typeof el.type === "function") aus.push((el.type as { name: string }).name);
  namen(el.props?.children, aus);
  return aus;
}

/** Sucht in einem React-Baum nach einem data-testid (ohne zu rendern). */
const hatTestId = (node: unknown, id: string): boolean => {
  if (Array.isArray(node)) return node.some((n) => hatTestId(n, id));
  if (typeof node !== "object" || node === null) return false;
  const props = (node as { props?: Record<string, unknown> }).props;
  if (!props) return false;
  return props["data-testid"] === id || hatTestId(props.children, id);
};
const OHNE_SUCHE = { searchParams: Promise.resolve({}) } as unknown as Parameters<typeof DashboardPage>[0];
const GESCHLOSSEN = { searchParams: Promise.resolve({ lobby: "geschlossen" }) } as unknown as Parameters<typeof DashboardPage>[0];

describe("/app: Schalter look_start_enabled", () => {
  beforeEach(() => {
    zustand.an = false;
    zustand.nurTurnier = false;
  });
  it("AUS (Standard): der bisherige Baum mit Seitenkopf und Spielarten, kein Look", async () => {
    const gefunden = namen(await DashboardPage(OHNE_SUCHE));
    expect(gefunden).toEqual(expect.arrayContaining(["PageShell", "PageHeader", "GameModes"]));
    expect(gefunden).not.toContain("MeineSpieleLook");
    expect(gefunden).not.toContain("LookSeite");
  });
  it("nach „Lobby schließen“ (?lobby=geschlossen) steht der kurze Hinweis; ohne den festen Wert nicht (kein frei gewählter Text)", async () => {
    expect(hatTestId(await DashboardPage(GESCHLOSSEN), "lobby-geschlossen")).toBe(true);
    expect(hatTestId(await DashboardPage(OHNE_SUCHE), "lobby-geschlossen")).toBe(false);
    expect(hatTestId(await DashboardPage({ searchParams: Promise.resolve({ lobby: "<b>x</b>" }) } as unknown as Parameters<typeof DashboardPage>[0]), "lobby-geschlossen")).toBe(false);
  });
  it("AUS im Turnier-Betrieb: das bisherige TurnierDashboard", async () => {
    zustand.nurTurnier = true;
    expect(namen(await DashboardPage(OHNE_SUCHE))).toEqual(["TurnierDashboard"]);
  });
  it("AN: Meine Spiele im Look, nicht der bisherige Baum", async () => {
    zustand.an = true;
    expect(namen(await DashboardPage(OHNE_SUCHE))).toEqual(["LookSeite", "MeineSpieleLook"]);
  });
  it("AN im Turnier-Betrieb: TurnierDashboardLook", async () => {
    zustand.an = true;
    zustand.nurTurnier = true;
    expect(namen(await DashboardPage(OHNE_SUCHE))).toEqual(["LookSeite", "TurnierDashboardLook"]);
  });
  it("die Weiche ist klein: der bisherige JSX steht unverändert in page.tsx (Quelltext-Wächter bleiben gültig)", () => {
    const s = lesen("src/app/app/page.tsx");
    expect(s).toContain("action={{ ...stand.action, label: t(stand.action.key, stand.action.vars) }}"); // Backlog 684: Label über den Schlüssel
    expect(s).toContain('data-testid="first-steps"');
    expect(s).toMatch(/if \(await lookAn\(\)\) return <LookSeite>/);
  });
});

describe("Meine Spiele im Look: Test-IDs, Zweige, gleichwertige Wege, nichts wird verdeckt", () => {
  const spiele = lesen("src/app/app/MeineSpieleLook.tsx");
  const turnier = lesen("src/app/app/TurnierDashboardLook.tsx");
  const bausteine = lesen("src/components/look/LookBausteine.tsx");
  it("Test-IDs der bisherigen Seite bleiben", () => {
    for (const id of ["stand-second", "charge-failed-self", "first-steps", "my-matches", "my-matches-open", "my-open-lobby", "my-match-row"]) expect(spiele, id).toMatch(new RegExp(`(data-testid|testId)=["{]+${id}`));
    expect(spiele).toContain("data-testid={`my-matches-${group.kind}`}");
    for (const id of ["my-tournaments", "my-tournament", "turnier-stand"]) expect(turnier, id).toMatch(new RegExp(`(data-testid|testId)="${id}"`));
    expect(bausteine).toContain('data-testid="page-stand"');
    expect(bausteine).toContain('data-testid="page-action"');
  });
  it("Neuling: zwei gleichwertige Wege (Team gründen, Einladungslink einfügen), keiner ist die Hauptaktion; die Stand-Karte bekommt dann keine", () => {
    expect(spiele).toContain('data-testid="weg-team-gruenden"');
    expect(spiele).toContain('data-testid="weg-einladungslink"');
    expect(spiele).toContain("aktion={neuling ? undefined : { ...stand.action, label: t(stand.action.key, stand.action.vars) }}"); // Backlog 684
    expect(turnier).toContain('data-testid="weg-einladungslink"');
    const neulingTeil = spiele.slice(spiele.indexOf('data-testid="first-steps"'), spiele.indexOf('data-testid="my-matches"'));
    expect(neulingTeil.match(/lk-btn-haupt/g), "im Neuling-Zustand ist „Team gründen“ die einzige Hauptaktion (orange), der Einladungslink steht gleichwertig daneben").toHaveLength(1);
    expect(spiele).toContain("stand={neuling ? undefined : (");
    expect(spiele).toContain("{!neuling && (");
  });
  it("genau eine Hauptaktion je Zustand (nie eine feste Leiste über der Navigation); das Eselsohr gehört nur der Karte mit Hauptaktion", () => {
    expect(spiele.match(/lk-btn-haupt/g)).toHaveLength(1); // nur der Neuling-Weg „Team gründen“; dann hat die Stand-Karte keine Aktion
    expect(turnier, "im Turnier-Betrieb steht die Hauptaktion nur in der Stand-Karte (Zu den Turnieren)").not.toContain("lk-btn-haupt");
    expect(bausteine.match(/lk-btn-haupt/g)).toHaveLength(1);
    expect(bausteine).toContain('aktion ? "lk-karte lk-stand lk-stand-haupt space-y-3"');
    expect(lesen("src/components/look/look.css")).toContain(".lk-stand:not(.lk-stand-haupt)::after { display: none; }");
    expect(spiele + turnier + bausteine).not.toMatch(/\bfixed\b|position:\s*fixed|data-page-action/);
  });
  it("Look-Fußzeile wie auf der Startseite (bisherige Fußzeile wird dann ausgeblendet); Fehler des Einladungsfeldes rückt in den sichtbaren Bereich", () => {
    expect(spiele).toContain("<LookFuss />");
    expect(turnier).toContain("<LookFuss />");
    const feld = lesen("src/app/app/EinladungslinkFeld.tsx");
    expect(feld).toContain('scrollIntoView({ block: "nearest" })');
    const css = lesen("src/components/look/look.css");
    expect(css).toContain(".lk-spielart::after { opacity: 0; }"); // Eselsohr der Auswahlkarten nur bei Hover und Fokus
    expect(css).toContain(".lk-wegkarte-form button { scroll-margin-bottom: 7rem; }");
  });
  it("Zustände mit Wort und Symbol (nie nur Farbe), Meldungen mit Rolle (Fehler alert, leer status)", () => {
    expect(bausteine).toContain('const SYMBOL: Record<LookStatusTon, string> = { ok: "✓", warn: "▲", danger: "!", info: "i", neutral: "•" };');
    expect(bausteine).toContain('role={art === "error" ? "alert" : "status"}');
  });
  it("Zweige und Texte wie bisher: Zahlungen AUS ohne Abbuchungsmeldung, Turnier-Betrieb ohne Spiele, kein Guthaben", () => {
    expect(spiele).toContain("!aus && failures.length > 0");
    expect(turnier).toContain("turnierStatusSchluessel(t.status, aus)"); // Backlog 689a: Zustandswort über den Schlüssel; Zahlungen AUS = Bereit melden (Test in app-en-689.test.ts)
    expect(spiele + turnier).not.toMatch(/Guthaben|Aufladen|walletBalance/);
    expect(turnier).not.toContain("LookSpielarten");
  });
  it("das Einladungslink-Feld bekommt Klassen von außen und kennt selbst keine Look-Klassen", () => {
    const feld = lesen("src/app/app/EinladungslinkFeld.tsx");
    expect(feld).not.toMatch(/\blk-/);
    expect(feld).toContain("einladungsPfad(wert, [window.location.origin, appUrl])");
    expect(feld).toContain("router.push(pfad)");
    expect(feld).not.toMatch(/window\.location\.(href|assign|replace)\s*=|location\.assign/);
  });
});
