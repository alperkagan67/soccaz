import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { clickReady } from "./flows";

// Backlog 378: der Installationshinweis kommt erst beim zweiten Besuch, liegt unten über der Navigation, nie in Anmelden/Willkommen; schließbar und gemerkt, Knöpfe mindestens 44 px.
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
const hinweis = (page: Page) => page.getByRole("complementary", { name: "App installieren" });

async function besuch(context: BrowserContext, pfad = "/turniere") {
  const page = await context.newPage(); // neuer Tab: neue Sitzung, also ein neuer Besuch
  await page.goto(pfad);
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible({ timeout: 60_000 });
  return page;
}

async function gross(page: Page, name: string) {
  const box = (await hinweis(page).getByRole("button", { name }).boundingBox())!;
  expect(box.height, `${name}: Höhe`).toBeGreaterThanOrEqual(43.5);
  expect(box.width, `${name}: Breite`).toBeGreaterThanOrEqual(43.5);
}

test("iPhone: erst beim zweiten Besuch, unten über der Navigation, nicht beim Anmelden; Schließen bleibt gemerkt", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, userAgent: IPHONE });
  const erster = await besuch(context);
  await erster.waitForLoadState("networkidle");
  await expect(hinweis(erster)).toHaveCount(0);

  const anmelden = await besuch(context, "/anmelden");
  await anmelden.waitForLoadState("networkidle");
  await expect(hinweis(anmelden), "nie während des Anmeldens").toHaveCount(0);

  const page = await besuch(context);
  await expect(hinweis(page)).toBeVisible({ timeout: 60_000 });
  const box = (await hinweis(page).boundingBox())!;
  const nav = (await page.locator("body > nav, nav.fixed").last().boundingBox())!;
  expect(box.y + box.height, "liegt über der unteren Leiste").toBeLessThanOrEqual(nav.y + 1);
  expect(box.y, "liegt unten, nicht über dem Seitenanfang").toBeGreaterThan(400);
  await gross(page, "Hinweis schließen");
  await clickReady(hinweis(page).getByRole("button", { name: "Hinweis schließen" }));
  await expect(hinweis(page)).toHaveCount(0);

  const danach = await besuch(context);
  await danach.waitForLoadState("networkidle");
  await expect(hinweis(danach)).toHaveCount(0);
  await context.close();
});

test("Android: „Installieren“ und Schließen sind groß genug", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await besuch(context);
  const page = await besuch(context);
  await expect
    .poll(async () => {
      await page.evaluate(() => window.dispatchEvent(new Event("beforeinstallprompt"))); // der Browser meldet sich im Test nicht selbst
      return hinweis(page).count();
    }, { timeout: 30_000 })
    .toBe(1);
  await gross(page, "Installieren");
  await gross(page, "Hinweis schließen");
  await context.close();
});
