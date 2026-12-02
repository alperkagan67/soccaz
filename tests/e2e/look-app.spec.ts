import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { axeMelden } from "./axe-meldung";
import { closeContexts, run } from "./helpers";
import { newUserLook as newUser } from "./helpers-look";
import { setPlatformSetting } from "./helpers-db";

// Paket 3: /app (Meine Spiele) im neuen Look (Schalter look_start_enabled). Ziel: „Ich habe einen Einladungslink“ führt von hier bis /einladung/<Token>; Neuling hat zwei gleichwertige Wege.
// Mit BILDER_ZIEL=<Ordner> legt der Lauf Bilder bei 390 und 1440 ab.
const BILDER = process.env.BILDER_ZIEL;
const DUNKEL_BG = "rgb(15, 25, 20)"; // #0f1914
const TOKEN = "AbCdEfGhIjKlMnOpQrStUv"; // 22 Zeichen A-Za-z0-9_-

test.describe.configure({ mode: "serial" });
test.setTimeout(120_000);

test.beforeAll(async () => {
  await setPlatformSetting("look_start_enabled", true);
});
test.afterAll(async () => {
  await setPlatformSetting("look_start_enabled", false);
});
test.afterEach(async ({ browser }) => {
  await closeContexts(browser);
});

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

/** Nur GEZEICHNETE Bedienflächen im Hauptbereich messen (Streaming: vorher 0 x 0), unter 44 x 44 px ist ein Fund. */
async function zuKlein(page: Page): Promise<string[]> {
  await expect(page.locator("main .lk-btn, main .lk-zeile, main .lk-kachel").first()).toBeVisible({ timeout: 30_000 });
  const { gemessen, klein } = await page.locator("main .lk-btn, main .lk-textlink, main .lk-link, main .lk-zeile, main .lk-kachel").evaluateAll((els) => {
    const gezeichnet = els.filter((e) => e.getClientRects().length > 0);
    return {
      gemessen: gezeichnet.length,
      klein: gezeichnet
        .map((e) => ({ t: (e.textContent ?? "").trim().slice(0, 30), r: e.getBoundingClientRect() }))
        .filter((x) => x.r.height < 43.5 || x.r.width < 43.5)
        .map((x) => `${x.t}: ${Math.round(x.r.width)}x${Math.round(x.r.height)}`),
    };
  });
  expect(gemessen, "es wurden wirklich Bedienflächen gemessen").toBeGreaterThanOrEqual(4);
  return klein;
}

for (const [breite, hoehe] of [[390, 844], [1440, 900]] as const) {
  test(`Neuling (helles System) bei ${breite} px: dunkler Look, zwei gleichwertige Wege, Einladungslink führt bis /einladung/<Token>, Tippflächen, axe`, async ({ browser }) => {
    const page = await (await browser.newContext({ viewport: { width: breite, height: hoehe }, colorScheme: "light" })).newPage();
    await newUser(page, `lkapp${breite}`);
    await page.goto("/app");
    await expect(page.getByTestId("first-steps")).toBeVisible({ timeout: 60_000 });
    expect(await page.locator("body").evaluate((el) => getComputedStyle(el).backgroundColor), "dunkel trotz hellem Schema").toBe(DUNKEL_BG);
    // zwei gleichwertige Karten, keine Hauptaktion in der Stand-Karte
    await expect(page.getByTestId("weg-team-gruenden")).toBeVisible();
    await expect(page.getByTestId("weg-einladungslink")).toBeVisible();
    // kein seitliches Scrollen
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), "kein seitliches Scrollen").toBe(true);
    expect(await zuKlein(page), "Bedienflächen unter 44 x 44 px").toEqual([]);

    // Einladungslink: leer = Knopf gesperrt; fremde Adresse = Hinweis am Feld; gültiger Link = Weiterleitung auf /einladung/<Token>
    const feld = page.getByTestId("einladungslink-eingabe");
    const weiter = page.getByTestId("einladungslink-weiter");
    await expect(weiter).toBeDisabled();
    await feld.fill("https://fremd.example/einladung/" + TOKEN);
    await expect(weiter).toBeEnabled({ timeout: 15_000 });
    await weiter.click();
    await expect(page.getByTestId("einladungslink-fehler")).toBeInViewport({ timeout: 10_000 }); // am Handy nicht unter dem Bildschirmrand
    await expect(weiter).toBeInViewport();
    await expect(page.locator(".lk-fuss").first(), "Look-Fußzeile statt der bisherigen").toBeVisible({ timeout: 30_000 });
    await expect(page).toHaveURL(/\/app$/);
    await bild(page, "app-neuling", breite);

    await feld.fill(`${new URL(page.url()).origin}/einladung/${TOKEN}`);
    await weiter.click();
    await expect(page).toHaveURL(new RegExp(`/einladung/${TOKEN}$`), { timeout: 30_000 });

    // axe im Meldemodus, auf dem Look-Stand von /app
    await page.goto("/app");
    await expect(page.getByTestId("first-steps")).toBeVisible({ timeout: 60_000 });
    await axeMelden(page, test.info(), `look-app-neuling-${breite}`);
  });
}

for (const [teamBreite, teamHoehe] of [[390, 844], [1440, 900]] as const) test(`Mit Team bei ${teamBreite} px: Meine Spiele und Schnellzugriff im Look, kein doppeltes Spiel suchen, Inhalt nicht hinter der unteren Navigation`, async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: teamBreite, height: teamHoehe }, colorScheme: "light" })).newPage();
  await newUser(page, `lkappteam${teamBreite}`);
  await page.goto("/app/teams/neu");
  await page.getByLabel("Teamname").fill(`Lk App ${teamBreite} ${run}`);
  await page.getByRole("button", { name: "Team gründen" }).click();
  await page.waitForURL((url) => /^\/teams\/[a-z0-9-]+$/.test(url.pathname));
  await page.goto("/app");
  await expect(page.getByTestId("my-matches")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("first-steps"), "mit Team keine Neuling-Karten").toHaveCount(0);
  expect(await page.locator("body").evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(DUNKEL_BG);
  expect(await page.locator("main").getByRole("link", { name: "Spiel suchen" }).count(), "Spiel suchen höchstens einmal im Hauptbereich (Stand-Karte ODER Leerkarte)").toBeLessThanOrEqual(1);
  expect(await zuKlein(page), "Bedienflächen unter 44 x 44 px").toEqual([]);
  // das Ende der Seite liegt nach dem Scrollen nicht hinter der festen unteren Navigation
  await expect(page.locator(".lk-fuss-sprache button").last(), "Fußzeile ist geladen (Streaming), bevor nach unten gescrollt wird").toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const verdeckt = await page.locator(".lk-fuss-sprache button").last().evaluate((el) => {
    const r = el.getBoundingClientRect();
    const oben = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !(oben && (oben === el || el.contains(oben)));
  });
  expect(verdeckt, "letztes Bedienelement nicht von der unteren Navigation verdeckt").toBe(false);
  await page.evaluate(() => window.scrollTo(0, 0));
  await bild(page, "app-team", teamBreite);
});

test("Schalter AUS: das bisherige /app, kein Look", async ({ browser }) => {
  await setPlatformSetting("look_start_enabled", false);
  try {
    const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: "light" })).newPage();
    await newUser(page, "lkappaus");
    await page.goto("/app");
    await expect(page.locator("main")).toBeVisible({ timeout: 60_000 });
    await expect(page.locator("[data-look], .lk-karte")).toHaveCount(0);
    expect(await page.locator("body").evaluate((el) => getComputedStyle(el).backgroundColor), "bleibt hell").not.toBe(DUNKEL_BG);
  } finally {
    await setPlatformSetting("look_start_enabled", true);
  }
});
