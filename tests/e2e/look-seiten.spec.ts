import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { axeMelden } from "./axe-meldung";
import { clickReady, setupLobby } from "./flows";
import { closeContexts, devLogin, run, teamIdByName } from "./helpers";
import { newUserLook } from "./helpers-look";
import { query, setPlatformSetting, startMatchNow, userIdByEmail } from "./helpers-db";

// Paket 5a-1: Teams, Spiele und Spieler im Look (Schalter look_start_enabled), als Hülle um die unveränderten Seiten.
// Die Daten (Teams, Spiel) entstehen mit Schalter AUS (die geteilten Helfer arbeiten mit der bisherigen Oberfläche); danach schaltet der Test ein.
// Mit BILDER_ZIEL=<Ordner> legt der Lauf Bilder bei 390 und 1440 ab.
const BILDER = process.env.BILDER_ZIEL;
const DUNKEL = 150; // Summe der Kanäle (Rasengrund 15, 25, 20 liegt weit darunter, jedes Hell weit darüber)

test.describe.configure({ mode: "serial" });
test.setTimeout(240_000);

let matchId = "";
let nameA = "";
let slugA = "";
let captainA = "";

test.beforeAll(async ({ browser }) => {
  await setPlatformSetting("look_start_enabled", false);
  const lobby = await setupLobby(browser, "lksei");
  matchId = lobby.matchId;
  nameA = lobby.nameA;
  const teamId = await teamIdByName(nameA);
  slugA = (await query<{ slug: string }>("select slug from teams where id = $1", [teamId]))[0].slug;
  captainA = `lkseia-${run}@test.local`;
  await startMatchNow(matchId, 5);
  await lobby.a.context().close();
  await lobby.b.context().close();
  await setPlatformSetting("look_start_enabled", true);
});
test.afterAll(async () => {
  await setPlatformSetting("look_start_enabled", false);
});
test.afterEach(async ({ browser }) => {
  await closeContexts(browser);
});

const helligkeit = (farbe: string): number | null => {
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/.exec(farbe);
  if (!m || (m[4] !== undefined && Number(m[4]) === 0)) return null;
  return Number(m[1]) + Number(m[2]) + Number(m[3]);
};
const hintergrund = (page: Page) => page.locator("body").evaluate((el) => getComputedStyle(el).backgroundColor);

async function bild(page: Page, name: string, breite: number) {
  if (!BILDER) return;
  mkdirSync(BILDER, { recursive: true });
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  await page.setViewportSize({ width: breite, height: 900 });
  await page.waitForTimeout(300);
  const hoehe = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.setViewportSize({ width: breite, height: Math.min(Math.max(hoehe, 800), 7000) });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${BILDER}/${name}-${breite}.png` });
}

/** Die Seite steht im Look: dunkel trotz hellem System, die kompakte Look-Fußzeile ist da und die bisherige Fußzeile ist ausgeblendet, kein seitliches Scrollen. */
async function imLook(page: Page, was: string) {
  await expect(page.getByTestId("look-fuss"), `${was}: Look-Fußzeile`).toBeVisible({ timeout: 60_000 });
  expect(helligkeit(await hintergrund(page)), `${was}: dunkel trotz hellem Schema`).toBeLessThan(DUNKEL);
  await expect(page.locator("body > footer"), `${was}: die bisherige Fußzeile ist ausgeblendet`).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `${was}: kein seitliches Scrollen`).toBe(true);
}

for (const [breite, hoehe] of [[390, 844], [1440, 900]] as const) {
  test(`Gast (helles System) bei ${breite} px: Teamliste, Teamseite, Spieleliste, Spielseite, Spielerliste im Look, axe`, async ({ browser }) => {
    const page = await (await browser.newContext({ viewport: { width: breite, height: hoehe }, colorScheme: "light" })).newPage();
    const seiten: [string, string, string][] = [
      ["/teams", "Teamliste", "teamliste"],
      [`/teams/${slugA}`, "Teamseite", "teamseite"],
      ["/spiele", "Spieleliste", "spieleliste"],
      [`/spiele/${matchId}`, "Spielseite", "spielseite"],
      ["/spieler", "Spielerliste", "spielerliste"],
    ];
    for (const [pfad, was, name] of seiten) {
      await page.goto(pfad);
      await expect(page.getByRole("heading", { level: 1 }).first(), `${was}: Überschrift`).toBeVisible({ timeout: 60_000 });
      await imLook(page, was);
      await bild(page, name, breite);
      await axeMelden(page, test.info(), `look-seiten-${name}-${breite}`);
    }
  });
}

test("Angemeldeter Captain (390 px): Teamseite mit Einladungsfeld und Einstellungen und das eigene Profil im Look, axe", async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: "light" })).newPage();
  await devLogin(page, captainA, "Spieler lkseia");
  await page.goto(`/teams/${slugA}`);
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible({ timeout: 60_000 });
  await imLook(page, "Teamseite als Captain");
  await bild(page, "teamseite-captain", 390);
  await axeMelden(page, test.info(), "look-seiten-teamseite-captain-390");
  const id = await userIdByEmail(captainA);
  await page.goto(`/spieler/${id}`);
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible({ timeout: 60_000 });
  await imLook(page, "Profil");
  await bild(page, "profil", 390);
  await axeMelden(page, test.info(), "look-seiten-profil-390");
});

test("Erstnutzer: Beitritt über die Einladung führt auf eine dunkle Teamseite (kein Stilbruch nach dem Beitreten)", async ({ browser }) => {
  const teamId = await teamIdByName(nameA);
  const token = randomBytes(16).toString("base64url");
  await query("insert into invites (token, team_id, created_by, expires_at) values ($1, $2, $3, now() + interval '7 days')", [token, teamId, await userIdByEmail(captainA)]);
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: "light" })).newPage();
  await newUserLook(page, "lkseineu"); // Anmelden und Willkommen im Look
  await page.goto(`/einladung/${token}`);
  await clickReady(page.getByRole("button", { name: "Team beitreten" }));
  await expect(page).toHaveURL(new RegExp(`/teams/${slugA}$`), { timeout: 60_000 });
  await imLook(page, "Teamseite nach dem Beitritt");
  await bild(page, "teamseite-nach-beitritt", 390);
});

test("Schalter AUS: Teamseite und Spielerliste bleiben im bisherigen Aussehen", async ({ browser }) => {
  await setPlatformSetting("look_start_enabled", false);
  try {
    const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: "light" })).newPage();
    for (const pfad of [`/teams/${slugA}`, "/spieler", "/teams"]) {
      await page.goto(pfad);
      await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible({ timeout: 60_000 });
      await expect(page.locator("[data-look], [data-testid='look-fuss']"), `${pfad}: kein Look`).toHaveCount(0);
      expect(helligkeit(await hintergrund(page)), `${pfad}: bleibt hell`).toBeGreaterThan(DUNKEL);
    }
  } finally {
    await setPlatformSetting("look_start_enabled", true);
  }
});
