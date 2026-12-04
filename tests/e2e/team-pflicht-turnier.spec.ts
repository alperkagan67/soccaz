import { expect, test } from "@playwright/test";
import { clickReady } from "./flows";
import { closeContexts, createTeam, newUser, run } from "./helpers";
import { fuelleTeamNachName } from "./helpers-team";
import { query } from "./helpers-db";

// Team-Pflicht (Anwaltspaket): Ein Captain meldet sein Team erst an, wenn es vollständig ist (4 Mitglieder). Das Handy (390 px) zeigt statt einer Sackgasse
// den Stand "n von 4" und den Weg (Einladungslink teilen); nach dem Auffüllen geht die Anmeldung ohne Neuanfang.
test.use({ viewport: { width: 390, height: 844 } });
test.afterAll(async ({ browser }) => {
  await closeContexts(browser);
});

test("Captain mit zu kleinem Team: Meldung mit Ist/Soll und Einladungslink-Weg, danach Anmeldung möglich", async ({ browser }) => {
  const orgPage = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await newUser(orgPage, "tp0");
  const org = (await query<{ id: string }>("select id from users where email = $1", [`tp0-${run}@test.local`]))[0].id;
  const [t] = await query<{ id: string }>(
    `insert into tournaments (organizer_id, name, city, starts_on, format, max_teams, total_cents, hourly_cents, duration_min, status, registration_deadline, starts_at, is_private)
     values ($1, $2, 'Essen', (now() + interval '5 days')::date, 'knockout', 4, 16000, 8000, 120, 'registration', now() + interval '3 days', now() + interval '5 days', false) returning id`,
    [org, `Pflicht-Cup ${run}`],
  );

  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await newUser(page, "tp1");
  const team = `Pflicht FC ${run}`;
  await createTeam(page, team);
  await page.goto(`/turniere/${t.id}`);
  const anmelden = page.getByRole("button", { name: "Team anmelden" });
  const form = page.getByTestId("register-team");
  // Team zu klein: statt eines Knopfes mit Fehlermeldung die Karte mit zwei Wegen (B7c), ohne Anmelden-Knopf
  const karte = form.getByTestId("team-zu-klein");
  await expect(karte).toContainText("Dein Team hat erst 1 von 4 Spielern.", { timeout: 60_000 });
  await expect(karte.getByTestId("team-zu-klein-einladen")).toContainText("Einladungslink deines Teams teilen");
  await expect(karte.getByTestId("team-zu-klein-mitspieler")).toHaveCount(0); // Entscheid Orchestrator (B7c): Captain bekommt "Spieler einladen", nicht "Mitspieler finden"
  await expect(anmelden).toHaveCount(0);
  await expect(page.getByTestId("tournament-team").filter({ hasText: team })).toHaveCount(0); // nicht angemeldet
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), "kein seitliches Scrollen").toBe(true);

  // Mitglieder kommen dazu (hier per Datenbank, im Alltag über den Einladungslink): dieselbe Seite, ohne Neuanfang
  await fuelleTeamNachName(team, "tp1");
  await page.reload();
  await expect(anmelden).toBeVisible({ timeout: 60_000 });
  await page.waitForLoadState("networkidle");
  await clickReady(anmelden);
  await expect(page.getByTestId("tournament-team").filter({ hasText: team })).toBeVisible({ timeout: 20_000 });
});
