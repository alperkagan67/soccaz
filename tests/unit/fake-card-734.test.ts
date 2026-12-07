import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";

// Backlog 734: fakeCardReadyAction legt wie fakeTournamentCardAction ein Profil (pm_fake_<id>) an und bucht im Nachzahlfenster sofort ab (retryChargesInWindow, wie der Webhook).
// Sperre: nur im Fake-Modus, nie in Produktion. Die Sperr-Fälle erreichen weder Datenbank noch Sitzung (die Attrappen werfen, wenn doch).
vi.mock("@/db", () => ({ db: new Proxy({}, { get: () => { throw new Error("DB-ZUGRIFF"); } }) }));
vi.mock("@/server/session", () => ({ requireUser: async () => { throw new Error("SITZUNG-GERUFEN"); } }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/server/turnier-only", () => ({ assertSpielOffen: async () => {}, assertBereichOffen: async () => {} })); // Betriebsart-Sperre ist nicht Gegenstand; sie braucht einen Anfragekontext

// Backlog 721h: Kaltimport auf oberster Ebene (zählt nicht gegen das Zeitlimit eines Tests); die Mocks sind per vi.mock vorgezogen, die Sperren lesen die Umgebung beim Aufruf.
const { fakeCardReadyAction } = await import("@/server/payments/fake-card-actions");

afterEach(() => vi.unstubAllEnvs());

describe("Sperren (Verhalten)", () => {
  it("ohne PAYMENTS_FAKE: verweigert, kein Datenbank- und kein Sitzungszugriff", async () => {
    vi.stubEnv("PAYMENTS_FAKE", "");
    expect(await fakeCardReadyAction("0f6c2c1e-1111-2222-3333-444455556666")).toEqual({ error: "Nicht verfügbar." });
  });
  it("in Produktion (auch mit PAYMENTS_FAKE=1): harter Fehler, nichts wird angelegt", async () => {
    vi.stubEnv("PAYMENTS_FAKE", "1");
    vi.stubEnv("NODE_ENV", "production");
    await expect(fakeCardReadyAction("0f6c2c1e-1111-2222-3333-444455556666")).rejects.toThrow("PAYMENTS_FAKE=1 ist in Produktion verboten");
  });
});

describe("Aufbau (Quelltext)", () => {
  const quelle = readFileSync("src/server/payments/fake-card-actions.ts", "utf8");
  const start = quelle.indexOf("export async function fakeCardReadyAction");
  const ende = quelle.indexOf("export async function fakeAuthorizeAction");
  const body = quelle.slice(start, ende);
  it("Profil und Sofort-Abbuchung stehen erst NACH allen Sperren und nach dem Platz-Update", () => {
    const reihe = ["assertNoFakeInProduction()", "if (!fakeCardAllowed())", 'provider.name !== "fake"', "requireUser(", ".update(matchParticipants)", "await fakeProfilAnlegen(user.id)", "await retryChargesInWindow({ userId: user.id, matchId })"];
    const pos = reihe.map((t) => body.indexOf(t));
    expect(pos.every((p) => p >= 0), JSON.stringify(pos)).toBe(true);
    expect([...pos].sort((a, b) => a - b)).toEqual(pos);
  });
  it("der Profil-Helfer ist nicht exportiert und wird von beiden Test-Karten-Aktionen genutzt (kein Doppelcode)", () => {
    expect(quelle).not.toMatch(/export (async )?function fakeProfilAnlegen/);
    expect(quelle.split("fakeProfilAnlegen(").length - 1).toBe(3); // Definition + zwei Aufrufe
    expect(quelle).not.toMatch(/\.insert\(paymentProfiles\)[\s\S]*\.insert\(paymentProfiles\)/);
  });
  it("die Sofort-Abbuchung steht nirgends außerhalb von fakeCardReadyAction in dieser Datei", () => {
    expect(quelle.split("retryChargesInWindow(").length - 1).toBe(1);
  });
});
