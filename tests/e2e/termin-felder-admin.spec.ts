import { expect, test, type Page } from "@playwright/test";
import { closeContexts, devLogin, run } from "./helpers";
import { seedOwner } from "./helpers-db";

// Backlog 347 Phase 2b: die Admin-Masken (Ausgaben, Hallen, Ligen, Sponsoren, Profitag) nutzen DateField/DateTimeField.
// Sichtkontrolle bei 390 px (nur Admin, nicht im Look): Hinweis unter dem Feld, 44 px Höhe, kein seitliches Scrollen.
test.describe.configure({ mode: "serial" });
test.setTimeout(300_000); // fünf Admin-Seiten; die Hallenseite braucht im Dev-Server bis zu 40 s
test.use({ viewport: { width: 390, height: 844 } });
test.afterAll(async ({ browser }) => {
  await closeContexts(browser);
});

async function adminPage(browser: import("@playwright/test").Browser, key: string) {
  await seedOwner(key); // Admin 1 (Finanzen verlangt die Berechtigung finance)
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await devLogin(page, `${key}-${run}@test.local`, `Admin ${key}`);
  await expect(page).toHaveURL(/\/app$/);
  return page;
}

async function feldOk(page: Page, label: string | RegExp, type: "date" | "datetime-local", hinweis: RegExp) {
  const feld = page.getByLabel(label).first();
  await expect(feld).toBeVisible({ timeout: 60_000 });
  await expect(feld).toHaveAttribute("type", type);
  const box = (await feld.boundingBox())!;
  expect(box.height, "mindestens 44 px hoch").toBeGreaterThanOrEqual(43.5);
  await expect(page.locator("form").filter({ has: feld }).first()).toContainText(hinweis);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), "kein seitliches Scrollen").toBe(true);
}

test("Admin-Masken: Ausgaben, Hallen, Ligen, Sponsoren und Profitag zeigen Datum bzw. Zeitpunkt als einheitliches Feld", async ({ browser }) => {
  const page = await adminPage(browser, "tfa");
  await page.goto("/admin/finanzen/ausgaben");
  await feldOk(page, "Bezahlt am", "date", /Tag, Monat und Jahr/);
  await expect(page.locator('input[name="monat"]').first()).toHaveAttribute("type", "month"); // Monatsfelder bleiben
  await page.goto("/admin/hallen");
  await feldOk(page, "Gültig ab", "date", /Tag, Monat und Jahr/);
  await page.goto("/admin/ligen");
  await feldOk(page, /^Start/, "date", /Tag, Monat und Jahr/);
  await feldOk(page, /^Ende/, "date", /Tag, Monat und Jahr/);
  await page.goto("/admin/sponsoren");
  await feldOk(page, "Laufzeit ab", "date", /Tag, Monat und Jahr/);
  await page.goto("/admin/profitag");
  await feldOk(page, /^Beginn/, "datetime-local", /deutscher Zeit/);
  await feldOk(page, /^Bewerbung bis/, "datetime-local", /deutscher Zeit/);
});

test("Hallen: mehrere Preisformulare auf einer Seite haben je eine eigene Feld-id", async ({ browser }) => {
  const page = await adminPage(browser, "tfah");
  await page.goto("/admin/hallen");
  await expect(page.getByLabel("Gültig ab").first()).toBeVisible({ timeout: 60_000 });
  const ids = await page.locator('input[name="validFrom"]').evaluateAll((els) => els.map((e) => e.id));
  expect(ids.length).toBeGreaterThan(0);
  expect(new Set(ids).size, "keine doppelten ids").toBe(ids.length);
});
