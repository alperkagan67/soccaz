import { expect, test, type Page } from "@playwright/test";
import { closeContexts, newUser, run } from "./helpers";
import { query, userIdByEmail } from "./helpers-db";
import { clickReady } from "./flows";

// Backlog 154, 156, 157 (am Turnier): Ablehnen-Formular per Tastatur mit Pflichtfeldern, 44-px-Ziele, keine Namen, Rückmeldung nach der Antwort, Entzug zwischen Anzeige und Klick.
// Turnier und Halle bleiben stehen; das globale Aufraeumen der Testdaten loescht sie samt Beweiseintraegen (tests/cleanup.ts).
test.setTimeout(150_000);

test.afterEach(async ({ browser }) => {
  await closeContexts(browser);
});

async function aufbau(page: Page, key: string, turnier: string) {
  await newUser(page, key);
  const boss = await userIdByEmail(`${key}-${run}@test.local`);
  const [v] = await query<{ id: string }>("insert into venues (name, city, is_partner, active) values ($1, 'Essen', true, true) returning id", [`E2E Ablehnhalle ${key} ${run}`]);
  await query("insert into venue_access (venue_id, user_id, status, assigned_at) values ($1, $2, 'active', now())", [v.id, boss]);
  const [org] = await query<{ id: string }>("insert into users (email, name, city, onboarded_at) values ($1, $2, 'Essen', now()) returning id", [`org-${key}-${run}@test.local`, `Veranstalterin Geheim ${key}`]);
  const [t] = await query<{ id: string }>(
    `insert into tournaments (organizer_id, name, city, starts_on, format, max_teams, total_cents, hourly_cents, duration_min, status, registration_deadline, starts_at, is_private, venue_id, venue_access_required_snapshot, commission_percent_snapshot, final_share_cents)
     values ($1, $2, 'Essen', (now() + interval '6 days')::date, 'knockout', 4, 16000, 8000, 120, 'payment', now() + interval '4 days', now() + interval '6 days', false, $3, true, 10.00, 1000) returning id`,
    [org.id, turnier, v.id],
  );
  return { boss, venueId: v.id, tournamentId: t.id };
}

const oeffnen = async (page: Page, turnier: string) => {
  const karte = page.getByTestId("tournament-confirmation").filter({ hasText: turnier });
  await expect(karte).toBeVisible({ timeout: 60_000 });
  await page.waitForLoadState("networkidle");
  const zusammenfassung = karte.getByText("Turnier ablehnen (Grund angeben)");
  await zusammenfassung.focus();
  await page.keyboard.press("Enter");
  await expect(karte.getByRole("button", { name: "Ablehnung senden" })).toBeVisible();
  return karte;
};

test("Ablehnen per Tastatur: Pflichtfelder mit Fokus, 44 px, Rückmeldung bleibt stehen", async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  const turnier = `Ablehn-Cup ${run}`;
  const { tournamentId } = await aufbau(page, "hab", turnier);
  await page.goto("/halle");
  const karte = await oeffnen(page, turnier);
  await expect(page.getByTestId("halle-antwort")).toBeEmpty();

  for (const ziel of [karte.getByRole("button", { name: "Ablehnung senden" }), karte.locator("label", { hasText: "Sonstiges" }), karte.getByText("Turnier ablehnen (Grund angeben)")]) {
    expect((await ziel.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }

  // ohne Grund: Fehler an der Gruppe
  await clickReady(karte.getByRole("button", { name: "Ablehnung senden" }));
  await expect(karte.getByTestId("error-reasonCode")).toBeVisible();

  // "Sonstiges" ohne Anmerkung bleibt mit Fehler am Feld, Fokus dort, Eingabe bleibt
  await karte.getByRole("radio", { name: "Sonstiges" }).check();
  await karte.getByRole("button", { name: "Ablehnung senden" }).focus();
  await page.keyboard.press("Space");
  const anmerkung = karte.getByRole("textbox", { name: /Anmerkung/ });
  // leer: die Pflichtprüfung des Browsers hält das Formular an und setzt den Fokus auf das Feld
  await expect(anmerkung).toBeFocused();
  expect(await anmerkung.evaluate((el: HTMLTextAreaElement) => el.validity.valueMissing)).toBe(true);
  // zu kurz: die App prüft selbst und zeigt den Fehler am Feld
  await anmerkung.fill("ab");
  await clickReady(karte.getByRole("button", { name: "Ablehnung senden" }));
  await expect(anmerkung).toHaveAttribute("aria-invalid", "true");
  await expect(anmerkung).toHaveValue("ab");
  await expect(anmerkung).toBeFocused();
  await expect(karte.getByRole("radio", { name: "Sonstiges" })).toBeChecked();

  expect(await (await page.request.get("/halle")).text()).not.toContain("Veranstalterin Geheim");

  await anmerkung.fill("Hallendach wird repariert");
  await clickReady(karte.getByRole("button", { name: "Ablehnung senden" }));
  await expect(page.getByTestId("halle-antwort")).toContainText(`${turnier} ist abgelehnt.`, { timeout: 30_000 });
  await expect(page.getByTestId("tournament-declined-note")).toBeVisible();
  const [row] = await query<{ venue_declined_at: Date | null }>("select venue_declined_at from tournaments where id = $1", [tournamentId]);
  expect(row.venue_declined_at).not.toBeNull();
});

test("Zugang zwischen Anzeige und Klick entzogen: neutrale Meldung, keine Erfolgsmeldung", async ({ browser }) => {
  const page = await (await browser.newContext()).newPage();
  const turnier = `Entzug-Cup ${run}`;
  const { venueId, tournamentId } = await aufbau(page, "haz", turnier);
  await page.goto("/halle");
  const karte = await oeffnen(page, turnier);
  await query("update venue_access set status = 'revoked', revoked_at = now() where venue_id = $1", [venueId]);
  await karte.getByRole("radio", { name: "Belegt" }).check();
  await clickReady(karte.getByRole("button", { name: "Ablehnung senden" }));
  await expect(page.locator('[role="alert"]').filter({ hasText: /nicht/ }).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(`${turnier} ist abgelehnt.`)).toHaveCount(0);
  const [row] = await query<{ venue_declined_at: Date | null }>("select venue_declined_at from tournaments where id = $1", [tournamentId]);
  expect(row.venue_declined_at).toBeNull();
});
