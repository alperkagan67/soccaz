import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

// AC-17 (Entscheid t2q 2026-11-24), PR D, seit Variante B (Profil für Gäste sichtbar): Das Spielerprofil ist für Gäste nur sichtbar, wenn die Person es gewählt hat; sonst Weiterleitung zur Anmeldung mit Rücksprung, kein Name im Head.
// Suchmaschinen: standardmäßig nie; nur mit dem Schalter profile_index_enabled UND gast-sichtbarem Profil.
const NAME = "Zorro Vollname";
const sess = vi.hoisted(() => ({ user: null as null | { id: string; role: "player" | "admin" } }));
const prof = vi.hoisted(() => ({ calls: [] as unknown[], value: null as unknown }));
const nav = vi.hoisted(() => ({ redirected: null as null | string }));
vi.mock("@/server/session", () => ({ getCurrentUser: async () => sess.user }));
vi.mock("@/server/profiles", () => ({
  getPlayerProfile: async (...args: unknown[]) => {
    prof.calls.push(args);
    return prof.value;
  },
  playerSchedule: async () => ({ rows: [], hasMore: false }),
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
  sess.user = null;
  prof.calls = [];
  prof.value = { hidden: false, user: { name: NAME, profileGuestVisible: false, profilePublic: true } };
  nav.redirected = null;
  idx.an = false;
});

describe("generateMetadata des Profils", () => {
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
