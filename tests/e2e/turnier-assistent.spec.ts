import { mkdirSync } from "node:fs";
import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { axeMelden } from "./axe-meldung";
import { closeContexts, newUser, run } from "./helpers";
import { query, setPlatformSetting, userIdByEmail } from "./helpers-db";

// „Turnier anlegen“ als Assistent (Schalter turnier_assistent_enabled): Teams, Stadt, Halle mit Preisen, Zeit, Prüfen.
// Mit BILDER_ZIEL=<Ordner> legt der Lauf zusätzlich Bilder jedes Schritts bei 390 und 1440 ab.
const STADT = "Bottrop";
const LEER = "Bielefeld"; // hier legt der Test keine Halle an
const HALLE = `E2E Soccerhalle ${run}`;
const VERSTECKT = `E2E Halle ohne Preis ${run}`;
const BILDER = process.env.BILDER_ZIEL;
const halleIds: string[] = [];

async function halle(name: string, preise: [number, number][]) {
  const [v] = await query<{ id: string }>("insert into venues (name, city, address, is_partner, active, court_count) values ($1, $2, 'Hallenweg 1', true, true, 2) returning id", [name, STADT]);
  halleIds.push(v.id);
  for (const [dauer, preis] of preise) await query("insert into price_rules (venue_id, duration_min, price_cents, cost_cents, valid_from) values ($1, $2, $3, $3, '2020-01-01')", [v.id, dauer, preis]);
}

test.describe.configure({ mode: "serial" });
test.setTimeout(240_000);

test.beforeAll(async () => {
  await halle(HALLE, [[60, 8000], [90, 11000]]);
  await halle(`E2E Arena ${run}`, [[60, 9500], [90, 13000]]);
  await halle(VERSTECKT, []);
  await setPlatformSetting("turnier_assistent_enabled", true);
  await setPlatformSetting("payments_enabled", true); // Preise sind nur bei eingeschalteten Zahlungen zu sehen
});
test.afterAll(async () => {
  await setPlatformSetting("turnier_assistent_enabled", false);
  await setPlatformSetting("payments_enabled", false);
  for (const id of halleIds) await query("update venues set active = false where id = $1", [id]);
});
test.afterEach(async ({ browser }) => {
  await closeContexts(browser);
});

async function veranstalter(page: Page, key: string, admin = false) {
  await newUser(page, key);
  const id = await userIdByEmail(`${key}-${run}@test.local`);
  await query("update users set is_organizer = true, role = $2 where id = $1", [id, admin ? "admin" : "player"]);
  return id;
}

async function bild(page: Page, name: string) {
  if (!BILDER) return;
  mkdirSync(BILDER, { recursive: true });
  const vorher = page.viewportSize()!;
  for (const [breite, hoehe] of [[390, 844], [1440, 900]]) {
    await page.setViewportSize({ width: breite, height: hoehe });
    await page.screenshot({ path: `${BILDER}/${name}-${breite}.png`, fullPage: true });
  }
  await page.setViewportSize(vorher);
}

const assistent = (page: Page) => page.getByTestId("assistent");
const schritt = (page: Page, n: number) => expect(assistent(page)).toHaveAttribute("data-schritt", String(n), { timeout: 60_000 });
const weiter = (page: Page) => page.getByTestId("assistent-weiter").click();
const tag = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

async function schauen(page: Page, testInfo: TestInfo, name: string) {
  await bild(page, name);
  await axeMelden(page, testInfo, `Turnier-Assistent ${name}`);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `${name}: kein seitliches Scrollen`).toBe(true);
}

test("Veranstalter geht die fünf Schritte durch: eingegrenzt, mit Zurück und Ändern, Preis aus der Halle", async ({ browser }, testInfo) => {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  const id = await veranstalter(page, "tas");
  await page.goto("/app/turniere/neu");
  await schritt(page, 1);
  await expect(page.getByTestId("plan-hinweis")).toContainText("75 Minuten", { timeout: 60_000 });
  await page.waitForLoadState("networkidle");
  await expect(page.getByTestId("assistent-weiter")).toBeEnabled();
  await schauen(page, testInfo, "1-teams");

  // Fehler am Feld, Fokus dorthin
  await page.getByLabel(/Anzahl Teams/).fill("3");
  await weiter(page);
  await schritt(page, 1);
  await expect(page.getByLabel(/Anzahl Teams/)).toBeFocused();
  await schauen(page, testInfo, "1-teams-fehler");
  await page.getByLabel(/Anzahl Teams/).fill("8");
  await page.getByLabel(/Anzahl Teams/).press("Enter"); // Tastatur
  await schritt(page, 2);
  await page.getByLabel("Stadt").selectOption(STADT);
  await schauen(page, testInfo, "2-stadt");
  await weiter(page);

  await schritt(page, 3);
  await expect(page.getByRole("radio", { name: new RegExp(HALLE) })).toBeVisible();
  await expect(page.getByTestId("halle-option").filter({ hasText: HALLE })).toContainText("60 Min. 80,00");
  await expect(page.getByTestId("halle-option").filter({ hasText: HALLE })).toContainText("90 Min. 110,00");
  await expect(page.getByTestId("halle-nicht-kostenlos")).toBeVisible();
  await expect(assistent(page)).not.toContainText(VERSTECKT);
  await expect(page.getByTestId("hallen-ausgeblendet")).toHaveCount(0);
  await weiter(page); // ohne Wahl geht es nicht weiter
  await schritt(page, 3);
  await expect(page.getByTestId("error-venueId")).toBeVisible();
  await page.getByRole("radio", { name: new RegExp(HALLE) }).focus();
  await page.keyboard.press("Space");
  await schauen(page, testInfo, "3-halle");
  await weiter(page);

  await schritt(page, 4);
  await expect(page.getByLabel(/Wie lange/)).toHaveValue("75");
  await page.getByLabel(/Wie lange/).selectOption("60");
  await expect(page.getByTestId("dauer-warnung")).toContainText("15 Minuten länger");
  await page.getByLabel(/Wie lange/).selectOption("120");
  await expect(page.getByTestId("kosten-hinweis")).toContainText("160,00");
  await expect(page.getByTestId("zeit-zwischenstand")).toContainText("bestehende Buchungen der Halle werden noch nicht berücksichtigt");
  expect(await assistent(page).innerText(), "im Zwischenstand wird nichts als frei oder verfügbar bezeichnet").not.toMatch(/\bfrei(e|en|er)?\b|verfügbar/i);
  await page.getByLabel("Tag").fill(tag(20));
  await page.getByLabel("Startzeit").fill("10:00");
  await schauen(page, testInfo, "4-zeit");
  await weiter(page);

  await schritt(page, 5);
  await expect(page.getByLabel("Anmeldeschluss")).toHaveValue(`${tag(16)}T10:00`);
  await expect(page.getByTestId("summary-kosten")).toContainText("160,00");

  // Zurück im Browser = ein Schritt zurück, die Eingaben bleiben
  await page.goBack();
  await schritt(page, 4);
  await expect(page.getByLabel("Startzeit")).toHaveValue("10:00");
  await expect(page).toHaveURL(/\/app\/turniere\/neu$/);
  await weiter(page);
  await schritt(page, 5);

  // Ändern: andere Stadt verwirft die unpassende Halle, und das wird gesagt
  await page.getByRole("button", { name: "Stadt ändern" }).click();
  await schritt(page, 2);
  await page.getByLabel("Stadt").selectOption(LEER);
  await weiter(page);
  await schritt(page, 3);
  await expect(page.getByTestId("halle-verworfen")).toContainText(HALLE);
  await expect(page.getByTestId("keine-halle")).toContainText(LEER);
  await expect(page.getByTestId("halle-option")).toHaveCount(0);
  await schauen(page, testInfo, "3-keine-halle");
  await page.getByRole("radio", { name: /Meine Halle ist nicht dabei/ }).check();
  await page.getByLabel("Name und Adresse deiner Halle").fill("Sporthalle am Park, Parkweg 3");
  await schauen(page, testInfo, "3-eigene-halle");

  // doch wieder die Partnerhalle
  await page.getByTestId("assistent-zurueck").click();
  await schritt(page, 2);
  await page.getByLabel("Stadt").selectOption(STADT);
  await weiter(page);
  await schritt(page, 3);
  await page.getByRole("radio", { name: new RegExp(HALLE) }).check();
  await weiter(page);
  await schritt(page, 4);
  await weiter(page);
  await schritt(page, 5);
  await page.getByLabel("Name des Turniers").fill(`Assistent-Cup ${run}`);
  await schauen(page, testInfo, "5-pruefen");
  await page.getByRole("button", { name: "Turnier anlegen" }).click();
  await page.waitForURL(/\/turniere\/[0-9a-f-]{36}$/, { timeout: 90_000 });
  const [t] = await query<{ venue_id: string; hourly_cents: number; total_cents: number; city: string }>("select venue_id, hourly_cents, total_cents, city from tournaments where organizer_id = $1", [id]);
  expect(t).toMatchObject({ venue_id: halleIds[0], hourly_cents: 8000, total_cents: 16000, city: STADT });
  await bild(page, "6-angelegt");
});

test("Plattform-Admin sieht ausgeblendete Hallen mit Grund; Zahlungen AUS ohne Preise; Kartenzahlung erklärt die eigene Halle vorab", async ({ browser }, testInfo) => {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await veranstalter(page, "tasadm", true);
  const zurHalle = async () => {
    await page.goto("/app/turniere/neu");
    await expect(page.getByTestId("assistent-weiter")).toBeEnabled({ timeout: 60_000 });
    await weiter(page);
    await schritt(page, 2);
    await page.getByLabel("Stadt").selectOption(STADT);
    await weiter(page);
    await schritt(page, 3);
  };
  try {
    await zurHalle();
    await page.getByTestId("hallen-ausgeblendet").locator("summary").press("Enter");
    await expect(page.getByTestId("hallen-ausgeblendet")).toContainText(`${VERSTECKT}: kein eigener Preis für 60 Minuten`);
    await schauen(page, testInfo, "3-halle-admin");

    await setPlatformSetting("card_payments_enabled", true);
    await page.evaluate(() => window.sessionStorage.clear());
    await zurHalle();
    await expect(page.getByTestId("halle-eigen")).toContainText("nur ein Turnier ohne Hallenkosten");
    await schauen(page, testInfo, "3-halle-kartenzahlung");

    await setPlatformSetting("card_payments_enabled", false);
    await setPlatformSetting("payments_enabled", false);
    await page.evaluate(() => window.sessionStorage.clear());
    await zurHalle();
    await expect(page.getByTestId("halle-option").filter({ hasText: HALLE })).toContainText("2 Plätze");
    await expect(assistent(page)).not.toContainText("€");
    await schauen(page, testInfo, "3-halle-zahlungen-aus");
  } finally {
    await setPlatformSetting("card_payments_enabled", false);
    await setPlatformSetting("payments_enabled", true);
  }
});
