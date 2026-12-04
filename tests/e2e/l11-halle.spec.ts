import { expect, test, type Browser } from "@playwright/test";
import { clickReady, waitHydrated } from "./flows";
import { newUserLook } from "./helpers-look";
import { closeContexts, closeTestDb, run } from "./helpers";
import { query, setPlatformSetting, userIdByEmail } from "./helpers-db";
import { aktionsZaehler, L11_FENSTER, pruefeSeite, sammleFehler } from "./l11-pruefpunkte";

// L11 Reihe 5 (Halle), Look AN: F2 Öffnungszeiten und Sperrzeit, F3 Anfrage zusagen, F4 Mitarbeiter einladen. Höchstzahlen aus docs/ux/erstnutzer-ziele.md.
// F1 und F1b (Halle anmelden und absenden) fehlen hier noch. F3 wird an der Turnier-Zusage gemessen.
test.setTimeout(180_000);

const hallen: string[] = [];
test.beforeAll(async () => {
  await setPlatformSetting("look_start_enabled", true);
});
test.afterAll(async () => {
  await setPlatformSetting("look_start_enabled", false);
  // Hallen nur deaktivieren; Turniere und Beweiseinträge räumt das globale Aufräumen ab.
  for (const id of hallen) await query("update venues set active = false where id = $1", [id]);
  await closeTestDb();
});
test.afterEach(async ({ browser }) => {
  await closeContexts(browser);
});

const neueSeite = async (browser: Browser, f: (typeof L11_FENSTER)[number]) =>
  (await browser.newContext({ viewport: { width: f.width, height: f.height }, colorScheme: "light" })).newPage();

for (const f of L11_FENSTER) {
  test(`F3 zusagen, F2 Zeiten und Sperrzeit, F4 Mitarbeiter einladen (${f.name})`, async ({ browser }) => {
    const page = await neueSeite(browser, f);
    const key = `l11h${f.name}`;
    const fehler = sammleFehler(page); // vor dem ersten Aufruf
    await newUserLook(page, key);
    const boss = await userIdByEmail(`${key}-${run}@test.local`);
    const [v] = await query<{ id: string }>("insert into venues (name, city, is_partner, active) values ($1, 'Essen', true, true) returning id", [`E2E L11 Halle ${f.name} ${run}`]);
    hallen.push(v.id);
    await query("insert into venue_access (venue_id, user_id, status, assigned_at) values ($1, $2, 'active', now())", [v.id, boss]);
    const [org] = await query<{ id: string }>("insert into users (email, name, city, onboarded_at) values ($1, 'Veranstalter L11', 'Essen', now()) returning id", [`org-${key}-${run}@test.local`]);
    const turnier = `L11 Zusage ${f.name} ${run}`;
    await query(
      `insert into tournaments (organizer_id, name, city, starts_on, format, max_teams, total_cents, hourly_cents, duration_min, status, registration_deadline, starts_at, is_private, venue_id, venue_access_required_snapshot, commission_percent_snapshot, final_share_cents)
       values ($1, $2, 'Essen', (now() + interval '6 days')::date, 'knockout', 4, 16000, 8000, 120, 'payment', now() + interval '4 days', now() + interval '6 days', false, $3, true, 10.00, 1000)`,
      [org.id, turnier, v.id],
    );

    await page.goto("/halle");
    const karte = page.getByTestId("tournament-confirmation").filter({ hasText: turnier });
    await expect(karte).toBeVisible({ timeout: 60_000 });
    await pruefeSeite(page, `Halle ${f.name}`);
    const f3 = aktionsZaehler("F3", 4);
    await f3.tu("Zusagen", () => clickReady(karte.getByRole("button", { name: "Zusagen" })));
    await f3.tu("Zusage bestätigen", () => clickReady(page.getByRole("dialog").getByRole("button", { name: "Zusagen" })));
    await expect(karte).toHaveCount(0, { timeout: 30_000 });
    f3.pruefe();

    await page.goto("/halle");
    const f2 = aktionsZaehler("F2", 6);
    await f2.tu("Kalender öffnen", () => clickReady(page.getByTestId("zeiten-link")));
    const speichern = page.getByRole("button", { name: "Öffnungszeiten speichern" });
    await waitHydrated(speichern, 60_000);
    await pruefeSeite(page, `Hallen-Kalender ${f.name}`);
    await f2.tu("Montag öffnen", () => page.locator(`#open-${v.id}-1`).check());
    await f2.tu("Speichern", () => clickReady(speichern));
    await expect(page.getByRole("status").filter({ hasText: "Gespeichert" })).toBeVisible({ timeout: 30_000 });
    const tag = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
    await f2.tu("Sperrzeit von", () => page.locator(`#sperre-von-${v.id}`).fill(`${tag}T18:00`));
    await f2.tu("Sperrzeit bis", () => page.locator(`#sperre-bis-${v.id}`).fill(`${tag}T20:00`));
    await f2.tu("Sperrzeit eintragen", () => clickReady(page.getByRole("button", { name: "Sperrzeit eintragen" })));
    await expect(page.getByText("Eingetragen.").first()).toBeVisible({ timeout: 30_000 });
    f2.pruefe();

    await page.goto("/halle");
    const f4 = aktionsZaehler("F4", 5);
    await f4.tu("Mitarbeiter öffnen", () => clickReady(page.getByTestId("mitarbeiter-link")));
    const einladen = page.getByRole("button", { name: "Einladen" });
    await waitHydrated(einladen, 60_000);
    await pruefeSeite(page, `Mitarbeiter ${f.name}`);
    const mail = `kollege-${key}-${run}@test.local`;
    await f4.tu("E-Mail eintragen", () => page.getByLabel("E-Mail-Adresse (Google)").fill(mail));
    await f4.tu("Einladen", () => clickReady(einladen));
    await expect(page.getByTestId("mitarbeiter-eingeladen")).toContainText(mail);
    f4.pruefe();
    expect(fehler.liste()).toEqual([]);
  });
}
