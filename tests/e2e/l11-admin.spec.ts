import { expect, test, type Browser, type Page } from "@playwright/test";
import { clickReady, setupLobby } from "./flows";
import { closeContexts, closeTestDb, devLogin, run } from "./helpers";
import { query, seedCharged, seedOwner, seedUserRole, setPlatformSetting, userIdByEmail } from "./helpers-db";
import { aktionsZaehler, messeSeite, pruefeSeite, sammleFehler } from "./l11-pruefpunkte";

// L11 Reihe 6 (Admin), Look AN: G1 Spiel mit Abbuchungen absagen und erstatten (Admin 1), dazu die Rechte von Admin 2 im Menü. Braucht PAYMENTS_FAKE=1 am Server.
// G1 startet hier auf /admin/spiele (dort steht der Zahlungsstatus je Spiel), das Ziel nennt /admin/finanzen. G2 (gescheiterte Turnier-Erstattung) steht in admin-turnier-erstattung.spec.ts
// und wird hier noch nicht im Look gemessen.
test.skip(process.env.PAYMENTS_FAKE !== "1", "braucht PAYMENTS_FAKE=1 (nur Tests)");
test.setTimeout(300_000);

test.afterAll(async () => {
  await setPlatformSetting("look_start_enabled", false);
  await setPlatformSetting("payments_enabled", false);
  await setPlatformSetting("card_payments_enabled", false);
  await closeTestDb();
});
test.afterEach(async ({ browser }) => {
  await closeContexts(browser);
});

const neueAdminSeite = async (browser: Browser) => (await browser.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: "light" })).newPage();

/** Spiel mit zwei Abbuchungen aufbauen; `key` hält Teams und Konten je Test getrennt. */
async function spielMitAbbuchungen(browser: Browser, key: string): Promise<string> {
  await setPlatformSetting("payments_enabled", true);
  await setPlatformSetting("card_payments_enabled", true);
  // setupLobby bedient das Willkommen ohne Look: Spiel erst mit Schalter AUS aufbauen, dann den Look für die Admin-Seiten einschalten.
  await setPlatformSetting("look_start_enabled", false);
  const { matchId } = await setupLobby(browser, key);
  await setPlatformSetting("look_start_enabled", true);
  await query("update matches set price_cents = 2000, cost_cents = 2000 where id = $1", [matchId]);
  const spieler = [await userIdByEmail(`${key}a-${run}@test.local`), await userIdByEmail(`${key}b-${run}@test.local`)];
  expect(await seedCharged(matchId, spieler, 1000)).toBe(2);
  await seedOwner(`${key}adm`);
  return matchId;
}

async function alsAdmin1(page: Page, key: string, ziel: string) {
  await devLogin(page, `${key}adm-${run}@test.local`, `Admin ${key}adm`, ziel);
  await page.waitForURL((u) => u.pathname === ziel, { timeout: 90_000 });
}

/** Die Ausnahme-Erstattungen sind gefüllt, obwohl sie keine Hauptaktion sind (Backlog 483). */
const AUSNAHME_ERSTATTUNG = /^Ausnahme-Erstattung buchen$/;

test("G1 absagen und erstatten in höchstens 6 Aktionen; Admin 2 sieht weder Finanzen noch Einstellungen", async ({ browser }) => {
  const matchId = await spielMitAbbuchungen(browser, "l11ag");
  await seedUserRole("l11agzwei", "admin", "Admin l11agzwei");

  const adm = await neueAdminSeite(browser);
  const fehler = sammleFehler(adm); // vor dem ersten Aufruf: die Anmeldung zählt mit
  await alsAdmin1(adm, "l11ag", "/admin/spiele");
  await pruefeSeite(adm, "Admin Spiele");

  const g1 = aktionsZaehler("G1", 6);
  await g1.tu("Team eintragen", () => adm.getByLabel("Team").fill(`L11AG-Heim ${run}`));
  await g1.tu("Filtern", () => clickReady(adm.getByRole("button", { name: "Filtern" })));
  const zeile = adm.locator("li", { hasText: `L11AG-Heim ${run}` }).first();
  await g1.tu("Finanzen öffnen", () => clickReady(zeile.getByTestId("finanzen-link")));
  await expect(adm.getByTestId("cancel-with-refund")).toBeVisible({ timeout: 60_000 });
  await pruefeSeite(adm, "Admin Finanzen je Spiel", { zusatzGefuellt: AUSNAHME_ERSTATTUNG }); // Backlog 483
  await g1.tu("Spiel absagen und erstatten", () => clickReady(adm.getByTestId("cancel-with-refund").getByRole("button", { name: "Spiel absagen und erstatten" })));
  const dlg = adm.getByRole("dialog", { name: "Spiel absagen und erstatten?" });
  await g1.tu("Grund eintragen", () => dlg.getByLabel("Grund der Absage").fill("Halle gesperrt"));
  await g1.tu("Endgültig bestätigen", () => clickReady(dlg.getByRole("button", { name: "Spiel endgültig absagen und erstatten" })));
  // Erst die Antwort der Absage abwarten, dann Zähler und Fehler prüfen.
  await expect(adm.getByTestId("cancel-requested").or(adm.getByTestId("absage-ergebnis")).first()).toBeVisible({ timeout: 60_000 });
  g1.pruefe();
  expect(fehler.liste()).toEqual([]);

  const zwei = await neueAdminSeite(browser);
  await devLogin(zwei, `l11agzwei-${run}@test.local`, "Admin l11agzwei", "/admin");
  await zwei.waitForURL((u) => u.pathname === "/admin", { timeout: 90_000 });
  await pruefeSeite(zwei, "Admin 2 Übersicht", { ohneHauptaktion: "Übersicht mit Zahlen und Aufgaben" });
  await expect(zwei.locator('a[href^="/admin/finanzen"]')).toHaveCount(0);
  await expect(zwei.locator('a[href^="/admin/einstellungen"]')).toHaveCount(0);

  // Zum Schluss: die Erstattungen laufen durch (gleiche Erwartung wie admin-absage-erstattung.spec.ts).
  await expect.poll(async () => (await query<{ status: string }>("select status from matches where id = $1", [matchId]))[0].status, { timeout: 60_000 }).toBe("cancelled");
});

// Bekannt rot. Wird der Fund behoben, meldet Playwright „unerwartet bestanden“: dann diesen Test und AUSNAHME_ERSTATTUNG entfernen.
test("Backlog 483 Finanzen je Spiel hat genau eine Hauptaktion", async ({ browser }) => {
  const matchId = await spielMitAbbuchungen(browser, "l11an");
  const adm = await neueAdminSeite(browser);
  await alsAdmin1(adm, "l11an", `/admin/finanzen/spiel/${matchId}`);
  await expect(adm.getByTestId("cancel-with-refund")).toBeVisible({ timeout: 60_000 });
  await expect.poll(async () => (await messeSeite(adm)).dunkel).toBe(true);
  const m = await messeSeite(adm);
  test.fail(true, "Backlog 483: mehrere gefüllte Aktionen");
  expect(m.haupt).toHaveLength(1);
});
