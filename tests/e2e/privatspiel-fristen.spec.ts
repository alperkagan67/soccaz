import { expect, test } from "@playwright/test";
import { clickReady } from "./flows";
import { closeContexts, newUser, run } from "./helpers";
import { query, userIdByEmail } from "./helpers-db";

// Privatspiel-Lobby (Entscheid Orchestrator): der Captain sieht ohne Suchen, bis wann was passiert und was er tun kann:
// angefragt = Antwortfrist der Halle, abgesagt = Frist für die neue Wahl, je mit dem nächsten Schritt als Knopf.
test.use({ viewport: { width: 390, height: 844 } });
test.setTimeout(180_000);
test.afterAll(async ({ browser }) => {
  await closeContexts(browser);
});

test("angefragt und abgesagt zeigen die Frist und den nächsten Schritt", async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await newUser(page, "pfc");
  const captain = await userIdByEmail(`pfc-${run}@test.local`);
  const team = async (name: string, slug: string) => (await query<{ id: string }>("insert into teams (name, slug, city, created_by, kind) values ($1, $2, 'Essen', $3, 'team') returning id", [name, slug, captain]))[0].id;
  const heim = await team(`Frist Heim ${run}`, `frist-heim-${run}`);
  const gast = await team(`Frist Gast ${run}`, `frist-gast-${run}`);
  await query("insert into team_members (team_id, user_id, role) values ($1, $2, 'admin')", [heim, captain]);
  const [m] = await query<{ id: string }>(
    "insert into matches (home_team_id, away_team_id, starts_at, duration_min, status, kind, visibility, venue_text, veto_status, veto_turn_deadline) values ($1, $2, date_trunc('minute', now() + interval '3 days'), 60, 'lobby', 'private', 'private', 'Testhalle Frist', 'halls', date_trunc('minute', now() + interval '12 hours')) returning id",
    [heim, gast],
  );

  await page.goto(`/lobby/${m.id}`);
  const feld = page.getByTestId("private-hall");
  await expect(feld).toHaveAttribute("data-zustand", "angefragt", { timeout: 90_000 });
  await expect(feld.getByTestId("private-hall-frist")).toContainText(/Die Halle antwortet bis (Mo|Di|Mi|Do|Fr|Sa|So)\.?, \d{2}\.\d{2}\., \d{2}:\d{2} Uhr/);
  await expect(feld.getByRole("link", { name: "Halle oder Termin ändern" })).toBeVisible();

  // abgesagt: Frist = eine Stunde vor Anstoß, die Anstoßzeit steht daneben
  await query("update matches set veto_status = 'none', veto_turn_deadline = null, scheduling_open = true, scheduling_deadline = starts_at - interval '1 hour' where id = $1", [m.id]);
  await page.reload();
  await expect(feld).toHaveAttribute("data-zustand", "abgesagt", { timeout: 90_000 });
  await expect(feld.getByTestId("private-hall-frist")).toContainText(/Neuen Termin wählen bis .* Uhr \(eine Stunde vor Anstoß .* Uhr\)\./);
  const knopf = feld.getByRole("link", { name: "Neuen Termin wählen" });
  const box = (await knopf.boundingBox())!;
  expect(box.height, "Tippfläche").toBeGreaterThanOrEqual(43.5);
  await clickReady(knopf);
  await expect(page.getByTestId("private-hall-form")).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), "kein seitliches Scrollen").toBe(true);
});
