import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

// AC-17 (Entscheid t2q 2026-11-24), PR D, seit Variante B (Profil für Gäste sichtbar): Das Spielerprofil ist für Gäste nur sichtbar, wenn die Person es gewählt hat; sonst Weiterleitung zur Anmeldung mit Rücksprung, kein Name im Head.
// Suchmaschinen: standardmäßig nie; nur mit dem Schalter profile_index_enabled UND gast-sichtbarem Profil.
const NAME = "Zorro Vollname";
const sess = vi.hoisted(() => ({ user: null as null | { id: string; role: "player" | "admin" }, sicht: undefined as undefined | "hall" | "member" | "guest" }));
const prof = vi.hoisted(() => ({ calls: [] as unknown[], value: null as unknown, schedule: [] as boolean[] }));
const nav = vi.hoisted(() => ({ redirected: null as null | string }));
vi.mock("@/server/look-schalter", () => ({ lookAn: async () => false })); // Paket L7b: die Seite fragt den Look-Schalter; hier gilt die bisherige Darstellung
vi.mock("@/server/session", () => ({ getCurrentUser: async () => sess.user }));
vi.mock("@/server/viewer-sicht", () => ({ getViewerSicht: async () => ({ user: sess.user, sicht: sess.sicht ?? "member" }) })); // Betreiber-Sicht: eigene Tests unten; sonst wie ein angemeldetes Mitglied
vi.mock("@/server/profiles", () => ({
  getPlayerProfile: async (...args: unknown[]) => {
    prof.calls.push(args);
    return prof.value;
  },
  playerSchedule: async (_userId: string, _seesPrivate: boolean, _page: number, fuerGast = false) => {
    prof.schedule.push(fuerGast);
    // wie der echte Server (K11): Gäste bekommen gar keine Spiele
    return {
      upcoming: fuerGast ? [] : [{ matchId: "m-up", kind: "team", startsAt: new Date("2027-01-01T18:00:00Z"), status: "confirmed", teamName: "A", opponentName: "B", venue: "Halle Geheim", schedulingOpen: false, isPrivate: false }],
      past: fuerGast ? [] : [{ matchId: "m-1", kind: "team", startsAt: new Date("2026-11-01T18:00:00Z"), status: "played", teamName: "A", opponentName: "B", venue: "Halle Geheim", goalsFor: 3, goalsAgainst: 1, outcome: "W", goals: 2, yellow: 1, red: 1, mvp: true, schedulingOpen: false, isPrivate: false }],
      hasMorePast: false,
      page: 1,
    };
  },
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  redirect: (to: string) => {
    nav.redirected = to;
    throw new Error("NEXT_REDIRECT");
  },
}));
vi.mock("@/components/Comments", () => ({ Comments: () => null }));
vi.mock("@/app/spieler/[id]/GastProfilHinweis", () => ({ GastProfilHinweis: () => null })); // Client-Formular mit Server-Aktion (zieht die Anmeldung nach): hier nur Platzhalter
const idx = vi.hoisted(() => ({ an: false }));
vi.mock("@/server/profil-sicht", () => ({ profilIndexierungAn: async () => idx.an }));

const root = path.resolve(import.meta.dirname, "../..");
const read = (p: string) => readFileSync(path.join(root, p), "utf8");
const params = (id: string) => ({ params: Promise.resolve({ id }), searchParams: Promise.resolve({}) }) as never;

beforeEach(() => {
  sess.sicht = undefined;
  sess.user = null;
  prof.calls = [];
  prof.schedule = [];
  prof.value = { hidden: false, user: { name: NAME, profileGuestVisible: false, profilePublic: true } };
  nav.redirected = null;
  idx.an = false;
});

describe("generateMetadata des Profils", () => {
  it("reiner Hallenbetreiber: Titel Spielerprofil, noindex, kein Name, das Profil wird nicht geladen (Security-Delta C, H3); das eigene Profil läuft den normalen Pfad", async () => {
    sess.user = { id: "h1", role: "player" };
    sess.sicht = "hall";
    const { generateMetadata } = await import("@/app/spieler/[id]/page");
    const md = await generateMetadata(params("u1"));
    expect(md.title).toBe("Spielerprofil");
    expect(md.robots).toMatchObject({ index: false, follow: false });
    expect(JSON.stringify(md)).not.toContain("Zorro");
    expect(prof.calls).toEqual([]);
    await generateMetadata(params("h1"));
    expect(prof.calls).toEqual([["h1", { id: "h1", role: "player" }]]);
  });
  it("Gast, Profil nicht für Gäste sichtbar (der Server liefert null): allgemeiner Titel, noindex/nofollow, kein Name im Head", async () => {
    prof.value = null;
    const { generateMetadata } = await import("@/app/spieler/[id]/page");
    const md = await generateMetadata(params("u1"));
    expect(md.title).toBe("Spielerprofil");
    expect(md.robots).toMatchObject({ index: false, follow: false });
    expect(JSON.stringify(md)).not.toContain("Zorro");
    expect(prof.calls).toEqual([["u1", null]]); // als Gast gefragt: der Server entscheidet
  });
  it("Gast, gast-sichtbares Profil: Name im Titel, aber noindex, solange die Indexierung nicht eingeschaltet ist; mit Schalter index", async () => {
    prof.value = { hidden: false, user: { name: NAME, profileGuestVisible: true, profilePublic: true } };
    const { generateMetadata } = await import("@/app/spieler/[id]/page");
    const md = await generateMetadata(params("u1"));
    expect(md.title).toBe(NAME);
    expect(md.robots).toMatchObject({ index: false, follow: false });
    idx.an = true;
    expect((await generateMetadata(params("u1"))).robots).toMatchObject({ index: true });
    prof.value = { hidden: false, user: { name: NAME, profileGuestVisible: false, profilePublic: true } }; // nur für Mitglieder sichtbar: auch mit Schalter nie index
    expect((await generateMetadata(params("u1"))).robots).toMatchObject({ index: false });
  });
  it("Angemeldet: der Name steht im Titel, die Seite bleibt noindex; ein verstecktes Profil bekommt den allgemeinen Titel", async () => {
    sess.user = { id: "v1", role: "player" };
    const { generateMetadata } = await import("@/app/spieler/[id]/page");
    const md = await generateMetadata(params("u1"));
    expect(md.title).toBe(NAME);
    expect(md.robots).toMatchObject({ index: false });
    prof.value = { hidden: true, name: NAME };
    expect((await generateMetadata(params("u1"))).title).toBe("Spielerprofil");
  });
});

describe("Seite: Gäste werden zur Anmeldung geleitet", () => {
  it("Gast, Profil nicht für Gäste sichtbar: Weiterleitung mit Rücksprung auf das Profil (auch bei unbekannter Kennung, kein Orakel)", async () => {
    prof.value = null;
    const { default: PlayerPage } = await import("@/app/spieler/[id]/page");
    await expect(PlayerPage(params("u1"))).rejects.toThrow("NEXT_REDIRECT");
    expect(nav.redirected).toBe(`/anmelden?next=${encodeURIComponent("/spieler/u1")}`);
    expect(prof.calls).toEqual([["u1", null]]);
  });
  it("angemeldet: keine Weiterleitung, das Profil wird mit dem Betrachter geladen", async () => {
    sess.user = { id: "v1", role: "player" };
    prof.value = null;
    const { default: PlayerPage } = await import("@/app/spieler/[id]/page");
    await expect(PlayerPage(params("u1"))).rejects.toThrow("NOT_FOUND");
    expect(nav.redirected).toBeNull();
    expect(prof.calls).toEqual([["u1", { id: "v1", role: "player" }]]);
  });
  it("reiner Hallenbetreiber: kein Name, keine Daten, das Profil wird gar nicht erst geladen; das eigene Profil bleibt erreichbar (Security-Delta C)", async () => {
    sess.user = { id: "h1", role: "player" };
    sess.sicht = "hall";
    prof.value = null;
    const { default: PlayerPage } = await import("@/app/spieler/[id]/page");
    const { renderToStaticMarkup } = await import("react-dom/server");
    const html = renderToStaticMarkup((await PlayerPage(params("u1"))) as never);
    expect(html).toContain("Dieses Profil ist nicht sichtbar");
    expect(prof.calls).toEqual([]);
    expect(html).not.toContain("u1");
    prof.value = null;
    await expect(PlayerPage(params("h1"))).rejects.toThrow("NOT_FOUND"); // eigenes Profil: normaler Pfad
    expect(prof.calls).toEqual([["h1", { id: "h1", role: "player" }]]);
    sess.sicht = undefined;
  });
});

describe("Suchmaschinen", () => {
  it("robots.txt sperrt /spieler/ (die Liste /spieler bleibt erlaubt)", async () => {
    const { robotsRules } = await import("@/lib/staging"); // robots.ts liest APP_ENV zur Anfragezeit; die Regeln der Produktion kommen aus robotsRules(false)
    const rules = robotsRules(false)[0] as { disallow: string[] };
    expect(rules.disallow).toContain("/spieler/");
    expect(rules.disallow).not.toContain("/spieler");
  });
  it("robots.txt erlaubt /spieler/ nur bei eingeschalteter Indexierung", async () => {
    const { robotsRules } = await import("@/lib/staging");
    expect((robotsRules(false, true)[0] as { disallow: string[] }).disallow).not.toContain("/spieler/");
    expect((robotsRules(true, true)[0] as { disallow?: string[] }).disallow ?? []).not.toContain("/spieler/"); // Staging sperrt ohnehin alles
  });
  it("die Sitemap nennt Spielerprofile nur mit eingeschalteter Indexierung und nur gast-sichtbare (Quelltext; Verhalten: Integration profil-gaeste)", () => {
    const src = read("src/app/sitemap.ts");
    expect(src).toContain("profilIndexierungAn()");
    expect(src).toContain("gastSichtbarWhere()");
  });
});

// Was Gäste bei einem gast-sichtbaren Profil sehen, ist GENAU das, was die Wahl verspricht (GAST_SICHT_TEXT, Nutzerentscheid K11): Name, Profilbild, Stadt, Position, Spiele, Siege, Unentschieden, Niederlagen, Tore, Spielstärke, Abzeichen und Teams.
// Alles andere ist für Gäste ausgeblendet, vor allem jede Spielzeile (Ergebnis, Ort, Uhrzeit); je ausgeblendetes Feld ein Beleg.
describe("Profilseite für Gäste: nur das, was die Wahl verspricht", () => {
  const voll = {
    hidden: false,
    gast: true,
    isSelf: false,
    bio: "Mein geheimer Steckbrief",
    form: ["W", "L"],
    eloHistory: [1000, 1020, 1015],
    winRate: 66,
    goalsPerGame: 1.5,
    gamer: { nickname: "Blitzer", accentColor: "green", shirtNumber: 9, favoriteClub: "Verein X", strongFoot: "links" },
    user: { id: "u1", name: NAME, city: "Essen", position: "Angriff", avatarUrl: null, isVerifiedPro: false, createdAt: null, profilePublic: true, profileGuestVisible: true, profileGuestDecidedAt: new Date() },
    stats: { matches: 12, wins: 7, draws: 1, losses: 4, goals: 9, yellowCards: 2, redCards: 1, mvps: 3, elo: 1111, cleanStreak: 0, winStreak: 4 },
    badges: [{ code: "first_match", awardedAt: new Date() }],
    teams: [{ id: "t1", name: "Teamname", slug: "teamname", role: "player", isVerified: false }],
    results: [],
    cityRank: 3,
    reliability: undefined,
  };
  const html = async (viewer: boolean) => {
    sess.user = viewer ? { id: "v1", role: "player" } : null;
    prof.value = voll;
    const { default: PlayerPage } = await import("@/app/spieler/[id]/page");
    const { renderToStaticMarkup } = await import("react-dom/server");
    return renderToStaticMarkup(await PlayerPage(params("u1")));
  };

  it("Gast sieht: Name, Stadt, Position, Spiele, Siege mit Unentschieden und Niederlagen, Tore, Spielstärke (Elo), Abzeichen, Teams", async () => {
    const m = await html(false);
    for (const t of [NAME, "Essen · Sturm", ">12<", ">Spiele<", ">7<", ">Siege<", "1 Remis · 4 Niederlagen", ">9<", ">Tore<", "1111", "Spielstärke (Elo)", "Abzeichen", "Teamname"]) expect(m, t).toContain(t);
  });

  it.each([
    ["dabei seit", "dabei seit"],
    ["Gelbe Karten", "Gelbe Karten"],
    ["Rote Karten", "Rote Karten"],
    ["Siegesserie", "Siegesserie"],
    ["Spieler des Spiels (MVP)", "Spieler des Spiels"],
    ["Elo-Verlauf", "Elo-Verlauf"],
    ["Siegquote", "Siegquote"],
    ["Spielverlauf", "Spielverlauf"],
    ["Form der letzten Spiele (S/U/N), auch wenn der Server sie lieferte", "Form der letzten Spiele"],
    ["Form-Kennung", 'data-testid="form"'],
    ["Ergebniszeile", "A 3:1 B"],
    ["Spielzeile (Verweis)", "past-match"],
    ["Tore pro Spiel", "Tore pro Spiel"],
    ["Ort der Spiele", "Halle Geheim"],
    ["Tore je Spiel", " · 2 Tore"],
    ["Gelbe Karte je Spiel", "× Gelb"],
    ["Rote Karte je Spiel", "× Rot"],
    ["Spieler des Spiels je Spiel", "Spieler des Spiels"],
    ["Kommende Spiele", "Kommende Spiele"],
    ["Kommentare", "Kommentare"],
  ])("Gast: %s ist ausgeblendet (Steckbrief, Spitzname, Nummer, Verein und Fuß kürzt schon der Server: Integration profil-gaeste)", async (_name, text) => {
    expect(await html(false)).not.toContain(text);
  });

  it("die Kürzung der Spieleliste passiert im Server: die Seite fragt als Gast mit fuerGast = true, als Angemeldeter mit false", async () => {
    await html(false);
    expect(prof.schedule).toEqual([true]);
    prof.schedule = [];
    await html(true);
    expect(prof.schedule).toEqual([false]);
  });

  it("Angemeldet sieht dieselben Felder wie bisher (Gegenprobe: die Ausblendung gilt nur für Gäste), auch Tore, Karten und Spieler des Spiels je Spiel", async () => {
    sess.user = { id: "v1", role: "player" };
    prof.value = { ...voll, gast: false, user: { ...voll.user, createdAt: new Date("2025-03-01T00:00:00Z") } };
    const { default: PlayerPage } = await import("@/app/spieler/[id]/page");
    const { renderToStaticMarkup } = await import("react-dom/server");
    const m = renderToStaticMarkup(await PlayerPage(params("u1")));
    expect(m).toContain("Form der letzten Spiele");
    for (const t of ["dabei seit", "Gelbe Karten", "Siegesserie", "Spieler des Spiels", "Elo-Verlauf", "Mein geheimer Steckbrief", "Blitzer", "Kommende Spiele", "Halle Geheim", " · 2 Tore", "× Gelb", "× Rot"]) expect(m, t).toContain(t);
  });

  it("die Wahl-Texte nennen genau diese Sicht (eine Quelle: GAST_SICHT_TEXT in Einstellungen und Hinweis, im Willkommen kommt sie mit Paket 4c)", async () => {
    const { GAST_SICHT_TEXT } = await import("@/lib/profil-gast");
    expect(GAST_SICHT_TEXT).toBe("Name, Profilbild, Stadt, Position, Statistik (Spiele, Siege, Unentschieden, Niederlagen, Tore, Rang in der Stadt), Spielstärke (Elo), Abzeichen (auch das Profi-Kennzeichen) und Teams"); // Backlog 452
    for (const f of ["src/app/app/einstellungen/ProfileForm.tsx", "src/app/spieler/[id]/GastProfilHinweis.tsx"]) expect(read(f), f).toContain("{GAST_SICHT_TEXT}"); // der Willkommen-Schritt (w1, Paket 4c) nimmt dieselbe Konstante
  });
});
