import { expect, test } from "@playwright/test";
import { clickReady, setupLobby } from "./flows";
import { closeContexts, closeTestDb, newUser } from "./helpers";
import { query, setPlatformSetting } from "./helpers-db";

// Backlog 257: Eine NEUE Karte gibt es nur bei eingeschalteten Zahlungen (oder in einem abrechnungsgebundenen Spiel). Bei Zahlungen AUS + Karte AN darf es keinen toten Knopf geben:
// Konto zeigt einen erklärenden Satz statt "Karte ändern", ein ungebundenes Spiel hat kein Kartenformular, ein gebundenes schon. Kurzlauf: Schalter bei offener Seite umlegen, Klick -> klare Meldung mit Ausweg.
// Läuft nur mit PAYMENTS_FAKE=1 (Testkarte).
test.skip(process.env.PAYMENTS_FAKE !== "1", "braucht PAYMENTS_FAKE=1 (nur Tests)");
test.describe.configure({ mode: "serial" });

test.beforeEach(async () => {
  await setPlatformSetting("payments_enabled", false);
  await setPlatformSetting("card_payments_enabled", true);
});
test.afterEach(async ({ browser }) => {
  await setPlatformSetting("payments_enabled", false);
  await setPlatformSetting("card_payments_enabled", false);
  await closeContexts(browser);
});
test.afterAll(async () => {
  await closeTestDb();
});

test("Zahlungen AUS + Karte AN: Konto zeigt einen erklärenden Satz statt eines toten Knopfes", async ({ browser }) => {
  const page = await (await browser.newContext()).newPage();
  await newUser(page, "kza");
  await page.goto("/app/einstellungen/zahlung");
  const section = page.getByTestId("account-card");
  await expect(section).toBeVisible();
  await expect(page.getByTestId("account-card-pausiert")).toContainText("noch nicht freigeschaltet");
  await expect(page.getByTestId("account-card-pausiert")).toContainText("ganz normal bei");
  await expect(section.getByRole("button")).toHaveCount(0); // weder "Karte ändern" noch Testkarte
  await expect(section).not.toContainText("Karte ändern");

  // Zahlungen AN: der Knopf ist wieder da, der Satz weg
  await setPlatformSetting("payments_enabled", true);
  await page.goto("/app/einstellungen/zahlung");
  await expect(page.getByTestId("account-card-pausiert")).toHaveCount(0);
  await expect(page.getByTestId("account-card")).toContainText("Karte ändern");
});

test("Zahlungen AUS: ungebundenes Spiel ohne Kartenformular, abrechnungsgebundenes Spiel mit Formular und Testkarte klappt", async ({ browser }) => {
  const { a, matchId } = await setupLobby(browser, "kzb");
  await a.goto(`/lobby/${matchId}`);
  await expect(a.getByTestId("card-form")).toHaveCount(0); // ungebunden: kostenlos, kein Kartenformular

  await query("update matches set final_share_cents = 1000 where id = $1", [matchId]); // Abrechnung hat begonnen
  await a.goto(`/lobby/${matchId}`);
  await expect(a.getByTestId("card-form")).toBeVisible();
  await a.getByLabel(/Ich erlaube Soccaz/).check();
  await clickReady(a.getByTestId("card-fake"));
  await expect(a.getByTestId("card-ready-text")).toBeVisible({ timeout: 15_000 });
});

test("Kurzlauf: Schalter bei offener Seite umlegen, Klick auf Karte hinterlegen: klare Meldung mit Ausweg", async ({ browser }) => {
  await setPlatformSetting("payments_enabled", true);
  const { a, matchId } = await setupLobby(browser, "kzc");
  await a.goto(`/lobby/${matchId}`);
  await expect(a.getByTestId("card-form")).toBeVisible();
  await a.getByLabel(/Ich erlaube Soccaz/).check();

  await setPlatformSetting("payments_enabled", false); // bei offener Seite
  await clickReady(a.getByTestId("card-fake"));
  const fehler = a.getByTestId("card-error");
  await expect(fehler).toContainText("noch nicht freigeschaltet");
  await expect(fehler).toContainText("nichts bezahlen");
  await expect(fehler).toContainText("ganz normal bei"); // Ausweg: ohne Karte beitreten
  await expect(a.getByTestId("card-ready-text")).toHaveCount(0);
});
