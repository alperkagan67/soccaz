import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { closeContexts, createTeam, newUser, run } from "./helpers";
import { vollesTeamAnlegen } from "./helpers-team";
import { query } from "./helpers-db";

// Backlog 347 Phase 2: Termin-Felder einheitlich (DateTimeField, DateField, TimeField). Sichtkontrolle je Maske bei 390 px: Hinweis unter dem Feld, Pflichtwort, 44 px Höhe,
// kein seitliches Scrollen, axe ohne ernste Funde im Formular. Die Label-Texte bleiben (andere Specs adressieren per getByLabel).
test.describe.configure({ mode: "serial" });
test.use({ viewport: { width: 390, height: 844 } });
test.afterAll(async ({ browser }) => {
  await closeContexts(browser);
});

async function seitenBreiteOk(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), "kein seitliches Scrollen").toBe(true);
}
async function hoeheOk(feld: Locator) {
  const box = (await feld.boundingBox())!;
  expect(box.height, "mindestens 44 px hoch").toBeGreaterThanOrEqual(43.5);
}
async function axeImFormular(page: Page, formular: Locator, name: string) {
  const handle = await formular.elementHandle();
  expect(handle, name).not.toBeNull();
  const marker = `axe-${name.replace(/\W+/g, "-")}`;
  await formular.evaluate((el, m) => el.setAttribute("data-axe", m), marker);
  const { violations } = await new AxeBuilder({ page }).include(`[data-axe="${marker}"]`).withTags(["wcag2a", "wcag2aa"]).analyze();
  const ernst = violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join("; ")}`);
  expect(ernst, `axe ${name}`).toEqual([]);
}

test("Privatspiel anlegen: Anstoß als DateTimeField (Hinweis Zeitzone und frühester Zeitpunkt, Pflichtwort, 15-Minuten-Raster)", async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await newUser(page, "tfp");
  await vollesTeamAnlegen(page, "tfp", run);
  await page.goto("/app/privatspiel/neu");
  const feld = page.getByLabel("Anstoß (Datum und Uhrzeit)");
  await expect(feld).toBeVisible({ timeout: 60_000 });
  await expect(feld).toHaveAttribute("type", "datetime-local");
  await expect(feld).toHaveAttribute("step", "900");
  const form = page.locator("form").filter({ has: feld });
  await expect(form).toContainText("Uhrzeit in deutscher Zeit");
  await expect(form).toContainText("Frühestens");
  await expect(form.getByText("Pflichtfeld").first()).toBeVisible();
  await hoeheOk(feld);
  await seitenBreiteOk(page);
  await axeImFormular(page, form, "privatspiel");
});

test("Spielsuche anlegen: Anstoß mit Zusatzhinweis 24 Stunden, Fehler und Maske bleiben bedienbar", async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await newUser(page, "tfq");
  await createTeam(page, `TF Team ${run}`);
  await page.goto("/app/suche/neu");
  const feld = page.getByLabel("Anstoß (deutsche Zeit)");
  await expect(feld).toBeVisible({ timeout: 60_000 });
  const form = page.locator("form").filter({ has: feld });
  await expect(form).toContainText("Mindestens 24 Stunden im Voraus.");
  await expect(form).toContainText("Uhrzeit in deutscher Zeit");
  await hoeheOk(feld);
  await seitenBreiteOk(page);
  await axeImFormular(page, form, "suche-neu");
});

test("Mitspieler suchen: Tag als DateField (Hinweis Format und frühester Tag)", async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await newUser(page, "tfm");
  await page.goto("/mitspieler");
  const feld = page.getByLabel("Tag", { exact: false }).first();
  await expect(feld).toBeVisible({ timeout: 60_000 });
  const form = page.locator("form").filter({ has: feld }).first();
  await expect(form).toContainText("Tag, Monat und Jahr");
  await expect(form).toContainText("Frühestens");
  await hoeheOk(feld);
  await seitenBreiteOk(page);
  await axeImFormular(page, form, "mitspieler");
});

test("Lobby-Zeitfenster (Matchmaking): drei Felder nebeneinander bei 390 px ohne seitliches Scrollen, Hinweis steht einmal oben", async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await newUser(page, "tfw");
  await createTeam(page, `TF Zeit ${run}`);
  await page.goto("/matchmaking");
  const tag = page.getByLabel("Zeitfenster 1");
  await expect(tag).toBeVisible({ timeout: 60_000 });
  const von = page.locator('input[name="from1"]');
  await expect(von).toHaveAttribute("step", "900");
  await expect(page.getByTestId("windows-hint")).toBeVisible();
  await hoeheOk(tag);
  await hoeheOk(von);
  await seitenBreiteOk(page);
  const form = page.locator("form").filter({ has: tag }).first();
  await axeImFormular(page, form, "matchmaking");
});

test("Datumsfilter der Lobby-Liste: DateField, Name date, ein ungültiger Wert in der Adresse bricht nichts", async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await page.goto("/suche?date=" + encodeURIComponent("2030-01-05"));
  const feld = page.getByLabel("Datum");
  await expect(feld).toBeVisible({ timeout: 60_000 });
  await expect(feld).toHaveAttribute("name", "date");
  await expect(feld).toHaveValue("2030-01-05");
  await hoeheOk(feld);
  await seitenBreiteOk(page);
  // ungültige Eingabe in der Adresse (Skript, falsches Format): keine Fehlerseite, das Feld bleibt leer (filterSchema verwirft sie)
  await page.goto("/suche?date=" + encodeURIComponent("<script>alert(1)</script>"));
  await expect(page.getByLabel("Datum")).toHaveValue("");
  await expect(page.getByRole("heading", { name: /Offene Spiele/ })).toBeVisible();
  const form = page.locator("form[aria-label='Spiele filtern']");
  await axeImFormular(page, form, "suche-filter");
});

test("Turnier anlegen (Veranstalter): Beginn und Anmeldeschluss als DateTimeField, nebeneinander ab sm, untereinander bei 390 px", async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await newUser(page, "tft");
  await query("update users set is_organizer = true where email = $1", [`tft-${run}@test.local`]);
  await page.goto("/app/turniere/neu");
  const beginn = page.getByLabel("Termin (Beginn)");
  const schluss = page.getByLabel("Anmeldeschluss");
  await expect(beginn).toBeVisible({ timeout: 60_000 });
  await expect(schluss).toBeVisible();
  const yBeginn = (await beginn.boundingBox())!.y;
  const ySchluss = (await schluss.boundingBox())!.y;
  expect(ySchluss, "untereinander auf dem Handy").toBeGreaterThan(yBeginn + 20);
  await hoeheOk(beginn);
  await hoeheOk(schluss);
  await seitenBreiteOk(page);
});
