import { expect, test, type Page } from "@playwright/test";
import { clickReady } from "./flows";
import { closeContexts, devLogin, onboard, run, seedUser } from "./helpers";
import { query } from "./helpers-db";

// Team-Pflicht: Wer auf "Anmelden und beitreten" klickt, ist nach Anmeldung und Willkommen von selbst im Team (0 Klicks für das Beitreten). Ein fremder Aufruf des
// Links ohne diese Absicht behält den Knopf, die Absicht gilt nur für den Token, für den sie gesetzt wurde, und nur einmal. Handy (390 px).
test.use({ viewport: { width: 390, height: 844 } });
test.afterEach(async ({ browser }) => {
  await closeContexts(browser);
});

async function einladungsTeam(key: string) {
  const owner = await seedUser(`${key}o`, `Captain ${key}`);
  const [team] = await query<{ id: string; slug: string }>("insert into teams (name, slug, city, color, created_by) values ($1, $2, 'Essen', 'blue', $3) returning id, slug", [`Auto FC ${key} ${run}`, `auto-fc-${key}-${run}`.toLowerCase(), owner]);
  await query("insert into team_members (team_id, user_id, role) values ($1, $2, 'admin')", [team.id, owner]);
  const token = `auto${key}`.padEnd(8, "x") + Buffer.from(`${key}-${run}-${Math.random()}`).toString("base64url").replace(/[^A-Za-z0-9_-]/g, "").padEnd(14, "Z").slice(0, 14);
  await query("insert into invites (token, team_id, created_by, expires_at) values ($1, $2, $3, now() + interval '7 days')", [token, team.id, owner]);
  return { team, token, owner };
}
const mitglieder = async (teamId: string, email: string) => (await query("select 1 from team_members tm join users u on u.id = tm.user_id where tm.team_id = $1 and u.email = $2", [teamId, email])).length;

async function neuAnmelden(page: Page, mail: string, name: string) {
  await page.getByLabel("E-Mail").fill(mail);
  await page.getByLabel("Name").fill(name);
  await page.getByRole("button", { name: "Als Dev-Nutzer anmelden" }).click();
}

test("Anmelden und beitreten: nach Anmeldung und Willkommen von selbst im Team, ohne Klick auf Team beitreten; das Cookie ist danach verbraucht", async ({ browser }) => {
  const { team, token } = await einladungsTeam("ab1");
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await page.goto(`/einladung/${token}`, { timeout: 90_000 });
  await expect(page.getByRole("button", { name: "Anmelden und beitreten" })).toBeVisible({ timeout: 60_000 });
  await clickReady(page.getByRole("button", { name: "Anmelden und beitreten" }));
  await expect(page).toHaveURL(/\/anmelden\?next=/, { timeout: 30_000 });
  const cookie = (await ctx.cookies()).find((c) => c.name === "socaz_einladung");
  expect(cookie, "Absichts-Cookie gesetzt").toBeTruthy();
  expect(cookie).toMatchObject({ httpOnly: true, sameSite: "Lax", path: "/einladung" });
  await neuAnmelden(page, `ab1-${run}@test.local`, "Spieler Auto");
  await onboard(page, "1995-05-05");
  await expect(page).toHaveURL(new RegExp(`/teams/${team.slug}\\?beigetreten=1`), { timeout: 60_000 });
  await expect(page.getByTestId("team-beigetreten")).toContainText("Du bist jetzt im Team");
  expect(await mitglieder(team.id, `ab1-${run}@test.local`)).toBe(1);
  expect((await ctx.cookies()).find((c) => c.name === "socaz_einladung"), "Cookie verbraucht").toBeUndefined();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), "kein seitliches Scrollen").toBe(true);
});

test("fremder Aufruf ohne Absicht: angemeldet und eingerichtet sieht man den Knopf und tritt NICHT von selbst bei", async ({ browser }) => {
  const { team, token } = await einladungsTeam("ab2");
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await devLogin(page, `ab2-${run}@test.local`, "Spieler Fremd");
  await onboard(page, "1995-05-05");
  await expect(page).toHaveURL(/\/app$/);
  await page.goto(`/einladung/${token}`);
  await expect(page.getByRole("button", { name: "Team beitreten" })).toBeVisible({ timeout: 60_000 });
  await page.waitForTimeout(2_500);
  await expect(page).toHaveURL(new RegExp(`/einladung/${token}$`));
  expect(await mitglieder(team.id, `ab2-${run}@test.local`)).toBe(0);
  await expect(page.getByTestId("auto-beitritt")).toHaveCount(0);
});

test("die Absicht gilt nur für ihren Token: mit dem Cookie für Einladung A bleibt Einladung B beim Knopf", async ({ browser }) => {
  const a = await einladungsTeam("ab3a");
  const b = await einladungsTeam("ab3b");
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await page.goto(`/einladung/${a.token}`, { timeout: 90_000 });
  await clickReady(page.getByRole("button", { name: "Anmelden und beitreten" }));
  await expect(page).toHaveURL(/\/anmelden\?next=/, { timeout: 30_000 });
  await neuAnmelden(page, `ab3-${run}@test.local`, "Spieler Zwei");
  // Statt der Rückkehr zu A öffnet die Person B: das Cookie gehört zu A
  await expect(page).toHaveURL(/\/willkommen/, { timeout: 30_000 });
  await page.goto(`/einladung/${b.token}`);
  await expect(page).toHaveURL(/\/willkommen\?next=/, { timeout: 30_000 }); // noch nicht eingerichtet: erst Willkommen
  await onboard(page, "1995-05-05");
  await expect(page).toHaveURL(new RegExp(`/einladung/${b.token}$`), { timeout: 60_000 });
  await expect(page.getByRole("button", { name: "Team beitreten" })).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(2_500);
  expect(await mitglieder(b.team.id, `ab3-${run}@test.local`)).toBe(0);
  expect(await mitglieder(a.team.id, `ab3-${run}@test.local`)).toBe(0);
});
