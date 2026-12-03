import { expect, test } from "@playwright/test";
import { closeContexts, newUser, run } from "./helpers";
import { query, setPlatformSetting, userIdByEmail } from "./helpers-db";

// 011 AC-5 (M3): Der Betreiber sieht in /halle Buchungen und Durchlaufgeld nur der eigenen Halle, ohne Namen; 390 und 1280 px ohne Querscrollen.
// Turnier und Halle bleiben stehen; das globale Aufraeumen der Testdaten loescht sie (tests/cleanup.ts).
test.setTimeout(120_000);

const eigene = `E2E Uebersichthalle ${run}`;
const fremde = `E2E Fremdhalle ${run}`;
const turnier = `Uebersicht-Cup ${run}`;
const fremdesTurnier = `Fremd-Cup ${run}`;

test.afterEach(async ({ browser }) => {
  await setPlatformSetting("payments_enabled", false); // Grundstand der E2E-Läufe
  await closeContexts(browser);
});

test("Betreiber sieht eigene Buchungen mit Monatswahl, keine fremden und keine Namen", async ({ browser }) => {
  const boss = await (await browser.newContext()).newPage();
  const org = await (await browser.newContext()).newPage();
  await newUser(boss, "hum");
  await newUser(org, "huo");
  const [bossId, orgId] = [await userIdByEmail(`hum-${run}@test.local`), await userIdByEmail(`huo-${run}@test.local`)];
  const halle = async (name: string) => (await query<{ id: string }>("insert into venues (name, city, is_partner, active) values ($1, 'Essen', true, true) returning id", [name]))[0].id;
  const [meine, andere] = [await halle(eigene), await halle(fremde)];
  await query("insert into venue_access (venue_id, user_id, status, assigned_at) values ($1, $2, 'active', now())", [meine, bossId]);
  for (const [venueId, name] of [[meine, turnier], [andere, fremdesTurnier]]) {
    await query(
      `insert into tournaments (organizer_id, name, city, starts_on, format, max_teams, total_cents, hourly_cents, duration_min, status, registration_deadline, starts_at, is_private, venue_id)
       values ($1, $2, 'Essen', now()::date, 'knockout', 4, 16000, 8000, 120, 'registration', now(), now(), false, $3)`,
      [orgId, name, venueId],
    );
  }

  await boss.goto("/halle");
  await expect(boss.getByRole("heading", { name: "Buchungen" })).toBeVisible({ timeout: 60_000 });
  const zeile = boss.getByTestId("halle-buchung").filter({ hasText: turnier });
  await expect(zeile).toContainText("Turnier · 0 Teams");
  await expect(zeile).toContainText("Hallenmiete 160,00");
  // Backlog 434: Zahlungen AUS (Grundstand) und nichts vorgemerkt -> kein Abschnitt; Zahlungen AN -> Abschnitt mit Leerzustand
  const durchlaufgeld = boss.getByRole("heading", { name: "Durchlaufgeld (vorgemerkt)" });
  await expect(durchlaufgeld).toHaveCount(0);
  await setPlatformSetting("payments_enabled", true);
  await boss.reload();
  await expect(durchlaufgeld).toBeVisible({ timeout: 60_000 });
  await expect(boss.getByTestId("kein-durchlaufgeld")).toBeVisible();
  const body = await boss.locator("body").innerText();
  expect(body).not.toContain(fremdesTurnier);
  expect(body).not.toContain("Spieler huo");

  for (const width of [390, 1280]) {
    await boss.setViewportSize({ width, height: 900 });
    expect(await boss.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), String(width)).toBeLessThanOrEqual(0);
  }

  // Monatswahl: ein GET-Formular, die Adresse trägt nur den Monat
  const monat = await boss.getByLabel("Zeitraum").locator("option").nth(1).getAttribute("value");
  await boss.getByLabel("Zeitraum").selectOption(monat!);
  await boss.getByRole("button", { name: "Anzeigen" }).click();
  await expect(boss).toHaveURL(new RegExp(`/halle\\?monat=${monat}$`), { timeout: 30_000 });
  await expect(boss.getByTestId("halle-buchung").filter({ hasText: turnier })).toBeVisible();
});
