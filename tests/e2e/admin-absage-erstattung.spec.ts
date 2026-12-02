import { expect, test } from "@playwright/test";
import { clickReady, setupLobby } from "./flows";
import { closeContexts, closeTestDb, devLogin, run } from "./helpers";
import { query, seedCharged, seedOwner, seedUserRole, setPlatformSetting, userIdByEmail } from "./helpers-db";

// Vertrag 012 AC-21: Absage eines Spiels mit Abbuchungen nur durch Admin 1, im Finanzbereich (/admin/finanzen/spiel/<id>): Pflichtgrund, Bestätigungsdialog mit Folge,
// Erstattung auf die Karten (Fake-Anbieter im Server). Läuft nur mit PAYMENTS_FAKE=1 wie die karte-*-Specs.
test.skip(process.env.PAYMENTS_FAKE !== "1", "braucht PAYMENTS_FAKE=1 (nur Tests)");
test.describe.configure({ mode: "serial" });

test.afterEach(async ({ browser }) => {
  await setPlatformSetting("payments_enabled", false);
  await setPlatformSetting("card_payments_enabled", false);
  await closeContexts(browser);
});
test.afterAll(async () => {
  await closeTestDb();
});

test("Admin 1 sagt ein abgebuchtes Spiel ab: Grund Pflicht, Dialog nennt die Folge, Erstattung läuft; Admin 2 hat keinen Zugang", async ({ browser }) => {
  test.setTimeout(300_000);
  await setPlatformSetting("payments_enabled", true);
  await setPlatformSetting("card_payments_enabled", true);
  const { matchId, a: captain } = await setupLobby(browser, "ab");
  await query("update matches set price_cents = 2000, cost_cents = 2000 where id = $1", [matchId]);
  const spieler = [await userIdByEmail(`aba-${run}@test.local`), await userIdByEmail(`abb-${run}@test.local`)];
  expect(await seedCharged(matchId, spieler, 1000)).toBe(2);
  const url = `/admin/finanzen/spiel/${matchId}`;

  // Captain: nach der Abbuchung kein Absage-Formular, nur der Hinweis ohne Link (Absage geht nur noch über Admin 1)
  await captain.goto(`/lobby/${matchId}`);
  await expect(captain.getByTestId("absage-nach-abbuchung")).toBeVisible();
  await expect(captain.getByTestId("absage-erstatten-link")).toHaveCount(0);
  await expect(captain.getByRole("button", { name: "Spiel absagen" })).toHaveCount(0);

  // Admin 2 (Rolle admin, nicht Owner): kein Zugang zum Finanzbereich dieses Spiels
  await seedOwner("abadm");
  await seedUserRole("abzwei", "admin", "Admin abzwei");
  const zwei = await (await browser.newContext()).newPage();
  await devLogin(zwei, `abzwei-${run}@test.local`, "Admin abzwei", "/app");
  await zwei.waitForURL((u) => u.pathname === "/app"); // Anmeldung fertig, bevor die nächste Seite aufgerufen wird
  await zwei.goto(url);
  await expect(zwei).toHaveURL((u) => u.pathname === "/app"); // die Weiterleitung für Admin 2 abwarten (sonst kann ein folgendes goto sie abbrechen)
  await expect(zwei.getByTestId("cancel-with-refund")).toHaveCount(0);

  // Admin 1
  const adm = await (await browser.newContext()).newPage();
  // Weg wie ein Admin ihn findet: Admin, Spiele (Zahlungsstatus je Zeile), Link Finanzen und Absage mit Erstattung
  await devLogin(adm, `abadm-${run}@test.local`, "Admin abadm", "/admin/spiele");
  await adm.getByLabel("Team").fill(`AB-Heim ${run}`);
  await clickReady(adm.getByRole("button", { name: "Filtern" }));
  const zeile = adm.locator("li", { hasText: `AB-Heim ${run}` }).first();
  await expect(zeile.getByTestId("zahlungsstatus")).toContainText("Bezahlt: 2 Plätze, zusammen 20,00");
  await clickReady(zeile.getByTestId("finanzen-link"));
  await expect(adm).toHaveURL(new RegExp(`/admin/finanzen/spiel/${matchId}$`));
  await expect(adm.getByTestId("cancel-with-refund")).toBeVisible();
  // auch in der Lobby führt für Admin 1 ein Link zur Absage mit Erstattung
  const lobby = await adm.context().newPage();
  await lobby.goto(`/lobby/${matchId}`);
  await expect(lobby.getByTestId("absage-erstatten-link")).toBeVisible();
  await lobby.close();
  // ungültige ID: Seite nicht gefunden statt Datenbankfehler (Next liefert hier Status 200 mit dem Inhalt der Fehlerseite)
  const seite = await adm.context().newPage();
  await seite.goto("/admin/finanzen/spiel/keine-gueltige-id");
  await expect(seite.getByRole("heading", { name: "Seite nicht gefunden" })).toBeVisible();
  await seite.close();
  await adm.getByTestId("cancel-with-refund").getByRole("button", { name: "Spiel absagen und erstatten" }).click();
  const dlg = adm.getByRole("dialog", { name: "Spiel absagen und erstatten?" });
  await expect(dlg).toBeVisible();
  await expect(dlg).toContainText("2 Zahlungen");
  await expect(dlg).toContainText(/10,00\s*€\s*\+\s*10,00\s*€/);
  await expect(dlg).toContainText("zusammen 20,00");
  await expect(dlg).toContainText("automatisch");
  await expect(dlg).toContainText("endgültig");
  // ohne Grund ist die Bestätigung gesperrt
  const bestaetigen = dlg.getByRole("button", { name: "Spiel endgültig absagen und erstatten" });
  await expect(bestaetigen).toBeDisabled();
  await dlg.getByLabel("Grund der Absage").fill("Halle gesperrt");
  await expect(bestaetigen).toBeEnabled();
  await bestaetigen.click();

  // Erstattung auf die Karten, Spiel abgesagt, Grund am Spiel und im Protokoll
  await expect
    .poll(async () => (await query<{ s: string; n: number }>("select (select status from matches where id = $1) as s, (select count(*)::int from payment_refunds where match_id = $1 and status = 'succeeded') as n", [matchId]))[0], { timeout: 40_000 })
    .toMatchObject({ s: "cancelled", n: 2 });
  // Rückmeldung nach dem Absenden: Meldung auf der Seite, Spielerzeilen und Spieleliste ohne Widerspruch, kein Sollwert der Hallenkosten
  await adm.reload();
  await expect(adm.getByTestId("absage-ergebnis")).toContainText("Spiel abgesagt, 2 Erstattungen veranlasst (20,00");
  await expect(adm.getByText("In der Lobby, offen")).toHaveCount(0);
  await expect(adm.getByText("Sollwert")).toHaveCount(0);
  await adm.goto("/admin/spiele");
  await adm.getByLabel("Team").fill(`AB-Heim ${run}`);
  await clickReady(adm.getByRole("button", { name: "Filtern" }));
  await expect(adm.locator("li", { hasText: `AB-Heim ${run}` }).first().getByTestId("zahlungsstatus")).toContainText(/20,00\s*€\s*von\s*20,00\s*€\s*zurückgezahlt/);
  // Backlog 307: bei abgesagten Spielen führt die Liste weiter zu den Finanzen; dort steht der Grund, und die Buchungszeilen sind auf dem Handy nicht abgeschnitten
  const abgesagtZeile = adm.locator("li", { hasText: `AB-Heim ${run}` }).first();
  await expect(abgesagtZeile.getByTestId("finanzen-link")).toContainText("Finanzen und Erstattungen");
  await adm.setViewportSize({ width: 390, height: 800 });
  await clickReady(abgesagtZeile.getByTestId("finanzen-link"));
  await expect(adm.getByTestId("absage-grund")).toContainText("Grund der Absage: „Halle gesperrt“");
  expect(await adm.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true); // kein seitliches Scrollen
  const buchung = adm.locator("section", { has: adm.getByRole("heading", { name: "Buchungen" }) }).locator("li").first();
  await expect(buchung).toBeVisible();
  expect(await buchung.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true); // Text bricht um statt abgeschnitten zu werden
  expect((await query<{ r: string }>("select cancel_reason as r from matches where id = $1", [matchId]))[0].r).toBe("Halle gesperrt");
  expect((await query("select 1 from audit_log where action = 'match.cancel_requested' and entity_id = $1", [matchId])).length).toBe(1);
});
