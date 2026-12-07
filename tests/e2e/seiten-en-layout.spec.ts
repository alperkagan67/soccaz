import { expect, test, type Locator, type Page } from "@playwright/test";
import { closeContexts, createTeam, newUser, run } from "./helpers";

// Erstnutzer-Test EN (07.12.): Layout auf 360 px, Look AUS. Tippflächen mindestens 44 px, Text nicht abgeschnitten, kein seitliches Scrollen.
// Braucht keine Seeds (Kopf, Filter und Formular stehen auch bei leerer Liste). Der Captain-Teil legt ein eigenes Team an.
test.setTimeout(150_000);
test.use({ viewport: { width: 360, height: 780 } });

test.afterEach(async ({ browser }) => {
  await closeContexts(browser);
});

const englisch = async (page: Page) => {
  await page.context().addCookies([{ name: "socaz_locale", value: "en", url: new URL(page.url() === "about:blank" ? process.env.E2E_BASE_URL ?? "http://127.0.0.1:3103" : page.url()).origin }]);
};

const hoehe = async (l: Locator) => (await l.boundingBox())?.height ?? 0;
const abgeschnitten = (l: Locator) => l.evaluate((el) => el.scrollWidth > el.clientWidth + 1);
const keinSeitwaerts = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test("/matchmaking EN, 360 px: Filter 44 px, nichts abgeschnitten, kein seitliches Scrollen", async ({ page }) => {
  await englisch(page);
  await page.goto("/matchmaking");
  const filter = page.getByRole("search");
  await expect(filter).toBeVisible();
  for (const feld of [filter.locator("select").first(), filter.locator("select").nth(1), filter.getByRole("button")]) {
    expect(await hoehe(feld)).toBeGreaterThanOrEqual(43.5);
    expect(await abgeschnitten(feld)).toBe(false);
  }
  await expect(filter.locator("select").nth(1).locator("option").first()).toHaveText("Any duration");
  await expect(filter.locator("select").first().locator("option", { hasText: "Other (NRW)" })).toHaveCount(1);
  expect(await keinSeitwaerts(page)).toBe(true);
});

test("/turniere EN, 360 px: Filter 44 px, nichts abgeschnitten, kein seitliches Scrollen", async ({ page }) => {
  await englisch(page);
  await page.goto("/turniere");
  const auswahl = page.locator("form select").first();
  await expect(auswahl).toBeVisible();
  expect(await hoehe(auswahl)).toBeGreaterThanOrEqual(43.5);
  expect(await abgeschnitten(auswahl)).toBe(false);
  const knopf = page.locator("form").filter({ has: page.locator("select") }).first().getByRole("button");
  expect(await hoehe(knopf)).toBeGreaterThanOrEqual(43.5);
  expect(await abgeschnitten(knopf)).toBe(false);
  await expect(auswahl.locator("option", { hasText: "Other (NRW)" })).toHaveCount(1);
  expect(await keinSeitwaerts(page)).toBe(true);
});

test("/matchmaking EN, Captain, 360 px: Zeitfenster, Datum eigene Zeile und nicht abgeschnitten, Pflichtmarke englisch", async ({ page }) => {
  await newUser(page, `enl${run}`.slice(0, 12));
  await createTeam(page, `EN Layout ${run}`);
  await englisch(page);
  await page.goto("/matchmaking");
  const tag = page.locator('input[type="date"]').first();
  await expect(tag).toBeVisible();
  const [t, von, bis] = [await tag.boundingBox(), await page.locator('input[type="time"]').first().boundingBox(), await page.locator('input[type="time"]').nth(1).boundingBox()];
  expect(t && von && bis).toBeTruthy();
  expect(t!.width).toBeGreaterThanOrEqual(250); // volle Zeile, nicht ein Drittel
  expect(t!.height).toBeGreaterThanOrEqual(43.5);
  expect(von!.y).toBeGreaterThan(t!.y + t!.height - 1); // Von/Bis stehen UNTER dem Datum
  expect(Math.abs(von!.y - bis!.y)).toBeLessThan(2); // und nebeneinander in einer Zeile
  expect(await abgeschnitten(tag)).toBe(false);
  await expect(page.getByText("Required").first()).toBeVisible();
  await expect(page.getByText("Pflichtfeld")).toHaveCount(0);
  const weiteres = page.getByRole("button", { name: /another time window/i });
  expect(await hoehe(weiteres)).toBeGreaterThanOrEqual(43.5);
  expect(await keinSeitwaerts(page)).toBe(true);
});
