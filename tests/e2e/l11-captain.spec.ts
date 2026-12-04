import { expect, test, type Browser } from "@playwright/test";
import { clickReady, waitHydrated } from "./flows";
import { newUserLook } from "./helpers-look";
import { closeContexts, closeTestDb, createTeam, run } from "./helpers";
import { fuelleTeamNachName } from "./helpers-team";
import { query, setPlatformSetting } from "./helpers-db";
import { aktionsZaehler, L11_FENSTER, pruefeSeite, sammleFehler } from "./l11-pruefpunkte";

// L11 Reihe 2 (Captain), Look AN: D2 Team zum Turnier anmelden, A3 Turnier wiederfinden, E3 Konto löschen mit Folgen. Höchstzahlen aus docs/ux/erstnutzer-ziele.md.
// Hier fehlen noch: A4, D3, D4, das Einladen der Spieler aus D2 und das zu kleine Team (steht in team-pflicht-turnier.spec.ts).
test.setTimeout(180_000);

test.beforeAll(async () => {
  await setPlatformSetting("look_start_enabled", true);
});
test.afterAll(async () => {
  await setPlatformSetting("look_start_enabled", false);
  await closeTestDb();
});
test.afterEach(async ({ browser }) => {
  await closeContexts(browser);
});

const neueSeite = async (browser: Browser, f: (typeof L11_FENSTER)[number]) =>
  (await browser.newContext({ viewport: { width: f.width, height: f.height }, colorScheme: "light" })).newPage();

for (const f of L11_FENSTER) {
  test(`D2 anmelden, A3 wiederfinden, E3 Folgen beim Löschen (${f.name})`, async ({ browser }) => {
    const page = await neueSeite(browser, f);
    await newUserLook(page, `l11c${f.name}`);
    const team = `L11 FC ${f.name} ${run}`;
    await createTeam(page, team);
    await fuelleTeamNachName(team, `l11c${f.name}`);
    const [ich] = await query<{ id: string }>("select id from users where email = $1", [`l11c${f.name}-${run}@test.local`]);
    const titel = `L11 Cup ${f.name} ${run}`;
    const [turnier] = await query<{ id: string }>(
      `insert into tournaments (organizer_id, name, city, starts_on, format, max_teams, total_cents, hourly_cents, duration_min, status, registration_deadline, starts_at, is_private)
       values ($1, $2, 'Essen', (now() + interval '5 days')::date, 'knockout', 4, 16000, 8000, 120, 'registration', now() + interval '3 days', now() + interval '5 days', false) returning id`,
      [ich.id, titel],
    );
    const fehler = sammleFehler(page);

    await page.goto("/turniere");
    const d2 = aktionsZaehler("D2 (nur Anmelden)", 8);
    await d2.tu("Turnier anmelden (Liste)", () => clickReady(page.getByTestId("tournament-row").filter({ hasText: titel }).getByTestId("tournament-register")));
    await expect(page).toHaveURL(new RegExp(`/turniere/${turnier.id}`));
    await pruefeSeite(page, `Turnier ${f.name}`);
    const anmelden = page.getByRole("button", { name: "Team anmelden" });
    await d2.tu("Team anmelden", () => clickReady(anmelden, 60_000));
    await expect(page.getByTestId("tournament-team").filter({ hasText: team })).toBeVisible({ timeout: 30_000 });
    d2.pruefe();

    await query("update tournaments set is_private = true where id = $1", [turnier.id]);
    await page.goto("/app");
    const a3 = aktionsZaehler("A3", 3);
    await a3.tu("Mein Turnier", () => clickReady(page.getByTestId("my-tournament").filter({ hasText: titel })));
    await expect(page).toHaveURL(new RegExp(`/turniere/${turnier.id}`));
    a3.pruefe();

    // E3 ab /app/einstellungen. Der letzte Klick wird gezählt, aber nicht ausgeführt: bis dahin müssen die Folgen sichtbar sein.
    await page.goto("/app/einstellungen");
    const e3 = aktionsZaehler("E3", 5);
    await e3.tu("Konto löschen öffnen", () => clickReady(page.getByRole("main").getByRole("link", { name: /^Konto löschen/ })));
    await expect(page.getByTestId("folgen-hindernisse").or(page.getByTestId("folgen-teams")).first()).toBeVisible({ timeout: 30_000 });
    await pruefeSeite(page, `Konto löschen ${f.name}`, { ohneHauptaktion: "Löschen ist eine rote Gefahrenfläche, keine Akzentfläche" });
    const endgueltig = page.getByRole("button", { name: "Konto endgültig löschen" });
    await waitHydrated(endgueltig);
    await e3.tu("LÖSCHEN tippen", () => page.getByLabel(/Tippe LÖSCHEN/).fill("LÖSCHEN"));
    await e3.tu("Konto endgültig löschen (nicht ausgeführt)", async () => expect(endgueltig).toBeEnabled());
    e3.pruefe();
    expect(fehler.liste()).toEqual([]);
  });
}
