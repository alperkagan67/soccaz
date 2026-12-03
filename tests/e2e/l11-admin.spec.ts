import { expect, test } from "@playwright/test";
import { clickReady, setupLobby } from "./flows";
import { closeContexts, closeTestDb, devLogin, run } from "./helpers";
import { query, seedCharged, seedOwner, seedUserRole, setPlatformSetting, userIdByEmail } from "./helpers-db";
import { aktionsZaehler, messeSeite, pruefeSeite, sammleFehler } from "./l11-pruefpunkte";

// L11 Reihe 6 (Admin), Look AN: G1 Spiel mit Abbuchungen absagen und erstatten (Admin 1), dazu die Rechte von Admin 2 im Menü. Braucht PAYMENTS_FAKE=1 am Server.
// G1 startet hier auf /admin/spiele (dort steht der Zahlungsstatus je Spiel), das Ziel nennt /admin/finanzen. G2 (gescheiterte Turnier-Erstattung) steht in admin-turnier-erstattung.spec.ts
// und wird hier noch nicht im Look gemessen.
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

test("G1 absagen und erstatten in höchstens 6 Aktionen; Admin 2 sieht weder Finanzen noch Einstellungen", async ({ browser }) => {
  await setPlatformSetting("payments_enabled", true);
  await setPlatformSetting("card_payments_enabled", true);
  // setupLobby bedient das Willkommen ohne Look: Spiel erst mit Schalter AUS aufbauen, dann den Look für die Admin-Seiten einschalten.
  await setPlatformSetting("look_start_enabled", false);
  const { matchId } = await setupLobby(browser, "lg");
  await setPlatformSetting("look_start_enabled", true);
  await query("update matches set price_cents = 2000, cost_cents = 2000 where id = $1", [matchId]);
  const spieler = [await userIdByEmail(`lga-${run}@test.local`), await userIdByEmail(`lgb-${run}@test.local`)];
  expect(await seedCharged(matchId, spieler, 1000)).toBe(2);
  await seedOwner("lgadm");
  await seedUserRole("lgzwei", "admin", "Admin lgzwei");

  const adm = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: "light" })).newPage();
  await devLogin(adm, `lgadm-${run}@test.local`, "Admin lgadm", "/admin/spiele");
  await adm.waitForURL((u) => u.pathname === "/admin/spiele", { timeout: 90_000 });
  const fehler = sammleFehler(adm);
  await pruefeSeite(adm, "Admin Spiele");

  const g1 = aktionsZaehler("G1", 6);
  await g1.tu("Team eintragen", () => adm.getByLabel("Team").fill(`LG-Heim ${run}`));
  await g1.tu("Filtern", () => clickReady(adm.getByRole("button", { name: "Filtern" })));
  const zeile = adm.locator("li", { hasText: `LG-Heim ${run}` }).first();
  await g1.tu("Finanzen öffnen", () => clickReady(zeile.getByTestId("finanzen-link")));
  await expect(adm.getByTestId("cancel-with-refund")).toBeVisible({ timeout: 60_000 });
  await pruefeSeite(adm, "Admin Finanzen je Spiel", { gefuellt: true });
  // Bekannter Fund, festgehalten: schlägt die Zeile fehl, ist er behoben und die Ausnahme oben muss weg.
  expect.soft((await messeSeite(adm)).gefuellt.length, "Backlog 483: mehrere gefüllte Aktionen").toBeGreaterThan(1);
  await g1.tu("Spiel absagen und erstatten", () => clickReady(adm.getByTestId("cancel-with-refund").getByRole("button", { name: "Spiel absagen und erstatten" })));
  const dlg = adm.getByRole("dialog", { name: "Spiel absagen und erstatten?" });
  await g1.tu("Grund eintragen", () => dlg.getByLabel("Grund der Absage").fill("Halle gesperrt"));
  await g1.tu("Endgültig bestätigen", () => dlg.getByRole("button", { name: "Spiel endgültig absagen und erstatten" }).click());
  g1.pruefe();
  expect(fehler.liste()).toEqual([]);

  const zwei = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: "light" })).newPage();
  await devLogin(zwei, `lgzwei-${run}@test.local`, "Admin lgzwei", "/admin");
  await zwei.waitForURL((u) => u.pathname === "/admin", { timeout: 90_000 });
  await pruefeSeite(zwei, "Admin 2 Übersicht", { ohneHauptaktion: "Übersicht mit Zahlen und Aufgaben" });
  await expect(zwei.locator('a[href="/admin/finanzen"]')).toHaveCount(0);
  await expect(zwei.locator('a[href="/admin/einstellungen"]')).toHaveCount(0);

  // Zum Schluss: die Erstattungen laufen durch (gleiche Erwartung wie admin-absage-erstattung.spec.ts).
  await expect.poll(async () => (await query<{ status: string }>("select status from matches where id = $1", [matchId]))[0].status, { timeout: 60_000 }).toBe("cancelled");
});
