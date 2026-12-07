import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { translate } from "@/lib/i18n";

// Admin-Seite ohne Recht: ein festes Ziel und ein fester Satz auf /app (keine Angabe zu Seite, ID oder Recht).
const z = vi.hoisted(() => ({ nutzer: null as Record<string, unknown> | null, nurTurnier: false, sprache: "de" as "de" | "en" }));

vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/navigation", () => ({ redirect: (ziel: string) => { throw new Error(`REDIRECT ${ziel}`); } }));
vi.mock("@/auth", () => ({ auth: async () => (z.nutzer ? { user: { id: "u1" } } : null) }));
vi.mock("@/db", () => ({ db: { select: () => ({ from: () => ({ where: async () => [z.nutzer] }) }) } }));
vi.mock("@/server/onboarding", () => ({ ensureStaffOnboarded: (u: unknown) => u }));
vi.mock("@/server/suche-assistent", () => ({ sucheAssistentAn: async () => false }));
vi.mock("@/server/look-schalter", () => ({ lookAn: async () => false }));
vi.mock("@/lib/turnier-only", () => ({ gesperrtFuerNutzer: () => z.nurTurnier }));
vi.mock("@/server/locale", () => ({ getT: async () => ({ t: (await import("@/lib/i18n")).translator(z.sprache) }) }));
vi.mock("@/server/zahlungen-aus", () => ({ zahlungenAus: async () => false }));
vi.mock("@/server/lobby", () => ({ myMatches: async () => [] }));
vi.mock("@/server/mygame", () => ({ myCurrent: async () => ({ games: [], open: [] }) }));
vi.mock("@/server/my-games", () => ({ myChargeFailures: async () => [] }));
vi.mock("@/server/requests", () => ({ myChallenges: async () => ({ incoming: [], outgoing: [] }) }));
vi.mock("@/server/teams", () => ({ listMyTeams: async () => [] }));
vi.mock("@/app/app/TurnierDashboard", () => ({ TurnierDashboard: function TurnierDashboard() { return null; } }));
vi.mock("@/components/look/LookSeite", () => ({ LookSeite: function LookSeite() { return null; } }));
vi.mock("@/app/app/MeineSpieleLook", () => ({ MeineSpieleLook: function MeineSpieleLook() { return null; } }));
vi.mock("@/app/app/TurnierDashboardLook", () => ({ TurnierDashboardLook: function TurnierDashboardLook() { return null; } }));

import DashboardPage from "@/app/app/page";
import { requirePermission } from "@/server/session";

const ZIEL = "REDIRECT /app?hinweis=keine-berechtigung";
const spieler = { id: "u1", name: "Murat Kaya", role: "player", isOwner: false, onboardedAt: new Date(), bannedAt: null, position: null, city: null };

type Knoten = { props?: Record<string, unknown> };
/** Sucht in einem React-Baum (auch in der Angabe `hinweis`) nach dem Element mit der Test-ID. */
const finde = (node: unknown, id: string): Knoten | null => {
  if (Array.isArray(node)) return node.map((n) => finde(n, id)).find(Boolean) ?? null;
  const props = (node as Knoten | null)?.props;
  if (!props) return null;
  return props["data-testid"] === id ? (node as Knoten) : finde(props.children, id) ?? finde(props.hinweis, id);
};
const seite = async (sp: Record<string, unknown>) => finde(await DashboardPage({ searchParams: Promise.resolve(sp) } as unknown as Parameters<typeof DashboardPage>[0]), "keine-berechtigung");

beforeEach(() => {
  z.nutzer = spieler;
  z.nurTurnier = false;
  z.sprache = "de";
});

/** Angaben der Meldung (StateMessage) im markierten Block. */
const meldung = async () => ((await seite({ hinweis: "keine-berechtigung" }))?.props?.children as Knoten | undefined)?.props;

describe("requirePermission", () => {
  it("ohne Recht: festes Ziel mit Hinweis, egal welche Seite oder ID", async () => {
    await expect(requirePermission("admin", "/admin/nutzer")).rejects.toThrow(new RegExp(`^REDIRECT /app\\?hinweis=keine-berechtigung$`));
    await expect(requirePermission("finance", "/admin/finanzen/spiel/abc")).rejects.toThrow(ZIEL);
  });
  it("mit Recht: keine Umleitung", async () => {
    z.nutzer = { ...spieler, role: "admin" };
    await expect(requirePermission("admin")).resolves.toMatchObject({ id: "u1" });
  });
  it("Gast: weiter zur Anmeldung", async () => {
    z.nutzer = null;
    await expect(requirePermission("admin", "/admin/nutzer")).rejects.toThrow("REDIRECT /anmelden?next=%2Fadmin%2Fnutzer");
  });
});

describe("/app zeigt den Hinweis", () => {
  it("nur beim festen Wert", async () => {
    expect(await meldung()).toMatchObject({ kind: "forbidden", title: "Dafür fehlt dir die Berechtigung.", reason: "Dieser Bereich ist nur für das Socaz-Team.", action: { label: "Weiter zu deinen Spielen", href: "/app" } });
    for (const sp of [{}, { hinweis: "<b>x</b>" }, { hinweis: ["keine-berechtigung", "x"] }]) expect(await seite(sp)).toBeNull();
  });
  it("auch im Turnier-Betrieb", async () => {
    z.nurTurnier = true;
    expect(await seite({ hinweis: "keine-berechtigung" })).not.toBeNull();
    expect(readFileSync("src/app/app/TurnierDashboard.tsx", "utf8")).toContain("{hinweis}");
  });
  it("auf Englisch", async () => {
    z.sprache = "en";
    expect(await meldung()).toMatchObject({ title: "You don't have permission for that.", reason: "This area is only for the Socaz team.", action: { label: "Continue to your matches", href: "/app" } });
    expect(translate("de", "app.keineBerechtigung")).toBe("Dafür fehlt dir die Berechtigung.");
  });
});

describe("ID-Seiten prüfen das Recht vor der ID", () => {
  for (const f of ["finanzen/spiel", "finanzen/turnier", "zahlungsstreit"]) {
    it(f, () => {
      const s = readFileSync(`src/app/admin/${f}/[id]/page.tsx`, "utf8").replace(/^import.*$/gm, "");
      expect(s.indexOf("await requirePermission(")).toBeGreaterThan(-1);
      expect(s.indexOf("await requirePermission(")).toBeLessThan(s.indexOf("notFound()"));
    });
  }
});
