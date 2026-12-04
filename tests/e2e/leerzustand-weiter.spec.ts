import { expect, test, type Browser, type Page } from "@playwright/test";
import { closeContexts, closeTestDb } from "./helpers";
import { setPlatformSetting } from "./helpers-db";

// Backlog 601: Livescore und Rangliste im Leerzustand mit genau einem Weg weiter zu den offenen Spielen; Handy 390, beide Looks, als Gast.
test.afterAll(async () => {
  await setPlatformSetting("look_start_enabled", false);
  await closeTestDb();
});
test.afterEach(async ({ browser }) => {
  await closeContexts(browser);
});

const handy = async (browser: Browser) => (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();

/** Der eine Link: sichtbar, Tippfläche mindestens 44 px, Schrift mindestens 14 px, führt auf die offenen Spiele. */
async function pruefeWeg(page: Page) {
  const link = page.locator("main").getByRole("link", { name: "Offene Spiele ansehen" });
  await expect(link).toHaveCount(1);
  await expect(link).toBeVisible();
  const mass = await link.evaluate((el) => ({ hoehe: el.getBoundingClientRect().height, schrift: parseFloat(getComputedStyle(el).fontSize) }));
  expect(mass.hoehe).toBeGreaterThanOrEqual(44);
  expect(mass.schrift).toBeGreaterThanOrEqual(14);
  await expect(page.locator("main .btn-primary")).toHaveCount(1);
  await link.click();
  await expect(page).toHaveURL(/\/suche$/, { timeout: 60_000 });
}

for (const look of [false, true]) {
  const name = look ? "Look AN" : "Look AUS";

  test(`Rangliste ohne Wertung (${name}): ein Weg weiter`, async ({ browser }) => {
    await setPlatformSetting("look_start_enabled", look);
    const page = await handy(browser);
    await page.goto("/rangliste?monat=2000-01"); // ein Monat ohne Spiele
    await expect(page.getByText("In diesem Monat wurden noch keine Spiele gewertet.")).toBeVisible({ timeout: 60_000 });
    await expect(page.locator("[data-look]")).toHaveCount(look ? 1 : 0);
    await pruefeWeg(page);
  });

  test(`Livescore ohne laufendes Spiel (${name}): ein Weg weiter`, async ({ browser }) => {
    await setPlatformSetting("look_start_enabled", look);
    const page = await handy(browser);
    await page.goto("/spiele");
    await expect(page.getByRole("heading", { level: 1, name: "Livescore" })).toBeVisible({ timeout: 60_000 });
    // Läuft aus einem anderen Test gerade ein Spiel, gibt es keinen Leerzustand (die Darstellung deckt tests/unit/leerzustand-weiter.test.ts ab)
    test.skip(!(await page.getByText("Gerade läuft kein Spiel.").isVisible()), "in der Testdatenbank läuft gerade ein Spiel");
    await expect(page.locator("[data-look]")).toHaveCount(look ? 1 : 0);
    await pruefeWeg(page);
  });
}
