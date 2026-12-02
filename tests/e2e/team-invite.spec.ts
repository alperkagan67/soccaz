import { expect, test } from "@playwright/test";
import { devLogin, onboard, run, closeContexts } from "./helpers";
import { clickReady, clickWhenReady } from "./flows";
import { query } from "./helpers-db";
import { seedFreeTournament, seedOrganizer, seedTeam } from "./turnier-tag-helpers";

test.afterEach(async ({ browser }) => {
  await closeContexts(browser);
});

test("Team gründen, Link erzeugen, zweiter Spieler tritt bei", async ({ browser }) => {
  // Spieler A
  const a = await (await browser.newContext()).newPage();
  await devLogin(a, `a-${run}@test.local`, "Spieler Anna");
  await onboard(a, "1995-05-05");
  await expect(a).toHaveURL(/\/app$/);

  await a.getByRole("link", { name: "Team gründen" }).first().click();
  await a.getByLabel("Teamname").fill(`FC Test ${run}`);
  await clickWhenReady(a, "Team gründen");
  await expect(a).toHaveURL(/\/teams\/fc-test-/);
  await expect(a.getByRole("heading", { name: `FC Test ${run}` })).toBeVisible();

  // Klick wiederholen, bis die Seite hydriert ist
  await expect(async () => {
    await a.getByRole("button", { name: "Einladungslink erstellen" }).click();
    await expect(a.getByLabel("Einladungslink")).toBeVisible({ timeout: 3000 });
  }).toPass({ timeout: 20_000 });
  const link = await a.getByLabel("Einladungslink").inputValue();
  expect(link).toMatch(/\/einladung\/[\w-]{20,}$/);

  // Spieler B über den Link, ohne Login
  const b = await (await browser.newContext()).newPage();
  await b.goto(link);
  await expect(b.getByRole("heading", { name: `FC Test ${run}` })).toBeVisible();
  await b.getByRole("button", { name: "Anmelden und beitreten" }).click();
  await b.getByLabel("E-Mail").fill(`b-${run}@test.local`);
  await b.getByLabel("Name").fill("Spieler Ben");
  await b.getByRole("button", { name: "Als Dev-Nutzer anmelden" }).click();
  await onboard(b, "1998-01-01");
  // nach dem Onboarding zurück zum Einladungslink: der Beitritt läuft von selbst (Absicht aus "Anmelden und beitreten"), kein Klick auf "Team beitreten"
  await expect(b).toHaveURL(/\/teams\/fc-test-[a-z0-9-]*\?beigetreten=1/, { timeout: 60_000 });
  await expect(b.getByTestId("team-beigetreten")).toContainText("Du bist jetzt im Team");
  await expect(b.getByText("Spieler Ben")).toBeVisible();
  await expect(b.getByText("Kader (2)")).toBeVisible();

  // Nicht-Admin sieht keinen Einladungsbereich
  await expect(b.getByRole("button", { name: "Einladungslink erstellen" })).toHaveCount(0);

  // Doppelter Teamname wird abgelehnt
  await a.goto("/app/teams/neu");
  await a.getByLabel("Teamname").fill(`fc test ${run}`);
  await clickWhenReady(a, "Team gründen");
  await expect(a.getByText("bereits vergeben")).toBeVisible();
});

test("Teamlink eines angemeldeten Teams: nach dem Beitritt direkt in den Turnier-Kader (privates Turnier, ohne Token in der Adresse)", async ({ browser }) => {
  const org = await seedOrganizer("kao");
  const turnier = await seedFreeTournament(org.id, "ka", 8);
  await query("update tournaments set is_private = true, invite_token = $2 where id = $1", [turnier.id, `geheim-ka-${run}`]);
  const team = await seedTeam(turnier.id, "kat", false);
  const token = `einladung-ka-${run}`;
  await query("insert into invites (token, team_id, created_by, expires_at) values ($1, $2, $3, now() + interval '1 day')", [token, team.teamId, team.captainId]);

  const p = await (await browser.newContext()).newPage();
  await devLogin(p, `kaneu-${run}@test.local`, "Spieler Neu", `/einladung/${token}`);
  await onboard(p, "1998-01-01");
  await expect(p).toHaveURL(/\/einladung\//);
  await clickWhenReady(p, "Team beitreten");
  await expect(p).toHaveURL(/\/teams\/tag-kat-[a-z0-9]+$/);
  const angebot = p.getByTestId("kader-angebot");
  await expect(angebot).toContainText(turnier.name);
  const knopf = angebot.getByRole("link", { name: "Zum Turnier: Kader beitreten" });
  await expect(knopf).toHaveAttribute("href", `/turniere/${turnier.id}`);
  const teamSeite = p.url();
  await knopf.click();
  await expect(p).toHaveURL(new RegExp(`/turniere/${turnier.id}$`), { timeout: 30_000 });
  await p.getByRole("button", { name: "Dem Turnier-Kader beitreten" }).click();
  await expect(p.getByTestId("tournament-player").filter({ hasText: "(du)" })).toBeVisible({ timeout: 20_000 });
  await p.goto(teamSeite);
  await expect(p.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(p.getByTestId("kader-angebot")).toHaveCount(0); // schon im Kader
});

test("unter 16: Weiter bleibt im Schritt Alter mit klarem Text, das Konto besteht (die Löschung am Server deckt die Integration player-onboarding-action)", async ({ page }) => {
  const year = new Date().getFullYear() - 12;
  await devLogin(page, `kid-${run}@test.local`, "Kind");
  await page.waitForURL(/\/willkommen/, { timeout: 90_000 });
  const form = page.getByTestId("assistent");
  const weiter = page.getByTestId("assistent-weiter");
  await expect(weiter).toBeEnabled({ timeout: 60_000 });
  await form.getByLabel(/^Stadt/).selectOption("Gelsenkirchen");
  await clickReady(weiter);
  await form.getByLabel(/^Position/).selectOption("Angriff");
  await clickReady(weiter);
  await expect(form).toHaveAttribute("data-schritt", "3");
  await form.getByLabel("Geburtsdatum").fill(`${year}-06-01`);
  await expect(page.getByTestId("unter-16-hinweis")).toBeVisible(); // Hinweis schon VOR dem Weiter
  await clickReady(weiter);
  // der Stopp im Schritt Alter: kein Sprung weiter, klarer Text, kein Löschen
  await expect(form).toHaveAttribute("data-schritt", "3");
  await expect(page.getByTestId("error-birthDate")).toContainText("Socaz ist ab 16");
  expect(page.url()).not.toContain("unter-16");
  expect((await query("select 1 from users where email = $1", [`kid-${run}@test.local`])).length).toBe(1);
});

test("ohne Login keine geschützten Seiten", async ({ page }) => {
  await page.goto("/app");
  await expect(page).toHaveURL(/\/anmelden/);
  await page.goto("/app/teams/neu");
  await expect(page).toHaveURL(/\/anmelden/);
});
