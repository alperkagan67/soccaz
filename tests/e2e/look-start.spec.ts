import { mkdirSync } from "node:fs";
import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { axeMelden } from "./axe-meldung";
import { clickReady } from "./flows";
import { closeContexts, run } from "./helpers";
import { newUserLook as newUser } from "./helpers-look";
import { query, setPlatformSetting, userIdByEmail } from "./helpers-db";

// Paket 2: Startseite im Look (Schalter look_start_enabled). Ziel 1 „Ich bin neu und möchte mit meinem Team mitspielen“ (Start, Anmelden bzw. Meine Spiele), Ziel 2 „Ich möchte mein Turnier wiederfinden“.
// Mit BILDER_ZIEL=<Ordner> legt der Lauf Bilder bei 390 und 1440 ab.
const BILDER = process.env.BILDER_ZIEL;
const DUNKEL_BG = "rgb(15, 25, 20)"; // #0f1914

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

/**
 * Alle Bedienflächen der Startseite im Look (Knöpfe, Textlinks, Textlinks in Karten, Fußzeilenlinks) mit gemessener Größe unter 44 x 44 px: leer heißt in Ordnung.
 * Die Look-Fußzeile und die Karten kommen per Streaming nach (bis dahin stehen sie im Dokument, sind aber 0 x 0): darum erst warten, bis die Fußzeile sichtbar ist, nur GEZEICHNETE Elemente
 * messen und verlangen, dass wirklich gemessen wurde (sonst bliebe die Prüfung leer grün oder, vor dem Laden, voller 0 x 0).
 */
async function zuKlein(page: Page): Promise<string[]> {
  await expect(page.locator(".lk-fuss").first()).toBeVisible({ timeout: 30_000 });
  await expect(page.locator(".lk-fuss-sprache button").last()).toBeVisible({ timeout: 30_000 });
  const { gemessen, klein } = await page.locator("main .lk-btn, main .lk-textlink, main .lk-link, main .lk-karte-link, .lk-fuss-link, .lk-fuss-sprache button").evaluateAll((els) => {
    const gezeichnet = els.filter((e) => e.getClientRects().length > 0);
    return {
      gemessen: gezeichnet.length,
      klein: gezeichnet
        .map((e) => ({ t: (e.textContent ?? "").trim().slice(0, 30), r: e.getBoundingClientRect() }))
        .filter((x) => x.r.height < 43.5 || x.r.width < 43.5)
        .map((x) => `${x.t}: ${Math.round(x.r.width)}x${Math.round(x.r.height)}`),
    };
  });
  expect(gemessen, "es wurden wirklich Bedienflächen gemessen (Knöpfe, Links, Fußzeile)").toBeGreaterThanOrEqual(12);
  return klein;
}
const hintergrund = (page: Page) => page.locator("body").evaluate((el) => getComputedStyle(el).backgroundColor);
async function bild(page: Page, name: string, breite: number) {
  if (!BILDER) return;
  mkdirSync(BILDER, { recursive: true });
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  await page.setViewportSize({ width: breite, height: 900 }); // erst die Breite setzen, dann die Höhe des Inhalts bei dieser Breite messen
  await page.waitForTimeout(300);
  const hoehe = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.setViewportSize({ width: breite, height: Math.min(Math.max(hoehe, 800), 7000) });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${BILDER}/${name}-${breite}.png` });
}

for (const [breite, hoehe] of [[390, 844], [1440, 900]] as const) {
  test(`Gast (helles System) bei ${breite} px: dunkler Look, EINE Hauptaktion, kein Foto, Ziel 1 führt zur Anmeldung, Tippflächen, Tastatur, axe`, async ({ browser }, testInfo: TestInfo) => {
    const page = await (await browser.newContext({ viewport: { width: breite, height: hoehe }, colorScheme: "light" })).newPage();
    await page.goto("/");
    await expect(page.getByTestId("start-hero")).toBeVisible({ timeout: 60_000 });
    expect(await hintergrund(page), "dunkel trotz hellem Schema").toBe(DUNKEL_BG);
    // Eine Hauptaktion; kein Foto (nur das Logo); Spielarten, Schritte und Zähler sind da
    await expect(page.locator(".lk-btn-haupt")).toHaveCount(1);
    await expect(page.getByTestId("home-main-action")).toHaveAttribute("href", "/anmelden");
    await expect(page.getByTestId("home-main-action")).toContainText("Jetzt starten");
    await expect(page.getByTestId("start-einladung"), "Weg für Teams, die es schon gibt").toContainText("Einladungslink");
    await expect(page.locator('main img[src*="reel"], main video')).toHaveCount(0);
    for (const id of ["game-modes", "mode-team", "mode-private", "mode-tournament", "how-it-works"]) await expect(page.getByTestId(id), id).toBeVisible();
    // Zähler unter der Schwelle sind ausgeblendet („0 Spiele“ wirbt nicht): jede gezeigte Zahl ist mindestens 10
    for (const wert of await page.locator("[data-testid=platform-stats] .lk-zahlen-wert").allInnerTexts()) expect(Number(wert), "gezeigter Zähler").toBeGreaterThanOrEqual(10);
    // Kopf ab 900 px zweispaltig mit dem Spielfeld, darunter nur der Text; keine Logo-Kachel im Kopf
    const feld = page.locator(".lk-spielfeld");
    if (breite >= 900) {
      await expect(feld).toBeVisible();
      const [t, f] = await Promise.all([page.locator(".lk-hero-spalte").boundingBox(), feld.boundingBox()]);
      expect(f!.x, "Spielfeld rechts neben dem Text").toBeGreaterThan(t!.x + t!.width - 1);
    } else {
      await expect(feld).toBeHidden();
    }
    await expect(page.locator(".lk-hero img")).toHaveCount(0);
    // EINE Seitenbreite: Kopf, Spielarten, Schritte und Fußzeile stehen links und rechts bündig (am Desktop 1100 px, am Handy die Seitenspalte); nichts ragt über den Bildschirm
    const raender = await page.evaluate(() => ["start-hero", "game-modes", "how-it-works", "look-fuss"].map((id) => { const r = document.querySelector("[data-testid=" + id + "]")!.getBoundingClientRect(); return { id, links: Math.round(r.left), rechts: Math.round(r.right) }; }));
    for (const r of raender) {
      expect(Math.abs(r.links - raender[0].links), r.id + " links bündig").toBeLessThanOrEqual(2);
      expect(Math.abs(r.rechts - raender[0].rechts), r.id + " rechts bündig").toBeLessThanOrEqual(2);
      expect(r.rechts, r.id + " innerhalb des Bildschirms").toBeLessThanOrEqual(breite);
    }
    if (breite >= 900) expect(raender[0].rechts - raender[0].links, "Seitenbreite am Desktop").toBeGreaterThan(1000);
    // Fußzeile in Gruppen: die bisherige ist ausgeblendet (die Links stehen genau einmal da), vier Gruppen mit Überschrift
    await expect(page.locator("body > footer")).toBeHidden();
    await expect(page.getByTestId("look-fuss")).toBeVisible();
    await expect(page.locator(".lk-fuss-gruppe")).toHaveCount(4);
    await expect(page.getByRole("link", { name: "Impressum" })).toHaveCount(1);
    // Tippflächen mindestens 44 px
    expect(await zuKlein(page), "Knöpfe, Textlinks und Fußzeilenlinks unter 44 x 44 px (Gast)").toEqual([]);
    // Handy: die letzte Zeile der Fußzeile liegt nach dem Scrollen ganz unten NICHT hinter der festen unteren Navigation
    if (breite < 640) {
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      // der letzte Eintrag der Seite ist die Sprachwahl, davor der letzte Link: beide müssen frei erreichbar sein
      for (const ziel of [".lk-fuss-sprache button", ".lk-fuss-link"]) {
        const verdeckt = await page.locator(ziel).last().evaluate((el) => {
          const r = el.getBoundingClientRect();
          const oben = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return !(oben && (oben === el || el.contains(oben)));
        });
        expect(verdeckt, ziel + ": nicht von der unteren Navigation verdeckt").toBe(false);
      }
      await page.evaluate(() => window.scrollTo(0, 0));
    }
    // Tastatur: Tab erreicht die Hauptaktion, der Fokusring ist sichtbar (3 px)
    let ring = "";
    for (let i = 0; i < 14 && !ring; i++) {
      await page.keyboard.press("Tab");
      ring = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        return el?.getAttribute("data-testid") === "home-main-action" ? getComputedStyle(el).outlineWidth : "";
      });
    }
    expect(ring, "Tab erreicht die Hauptaktion mit sichtbarem Fokus").toBe("3px");
    await axeMelden(page, testInfo, `Look-Start Gast ${breite}`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), "kein seitliches Scrollen").toBe(true);
    await bild(page, "start-gast", breite);
    await page.setViewportSize({ width: breite, height: hoehe });
    await clickReady(page.getByTestId("home-main-action"));
    await expect(page).toHaveURL(/\/anmelden/, { timeout: 30_000 });
  });
}

test("Angemeldet: Hauptaktion führt zu Meine Spiele; Ziel 2: das eigene Turnier steht schon auf der Startseite", async ({ browser }, testInfo: TestInfo) => {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: "light" })).newPage();
  await newUser(page, "lkstart");
  const id = await userIdByEmail(`lkstart-${run}@test.local`);
  const [t] = await query<{ id: string }>(
    `insert into tournaments (organizer_id, name, city, starts_on, format, max_teams, total_cents, hourly_cents, duration_min, final_share_cents, status, registration_deadline, starts_at, is_private, price_round, venue_access_required_snapshot, commission_percent_snapshot)
     values ($1, $2, 'Bottrop', (now() + interval '9 days')::date, 'knockout', 8, 16000, 8000, 120, 1000, 'registration', now() + interval '5 days', now() + interval '9 days', true, 1, false, 10.00) returning id`,
    [id, "Hallencup Bottrop"],
  );
  await page.goto("/");
  await expect(page.getByTestId("start-hero")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("home-main-action")).toContainText("Weiter zu Meine Spiele");
  await expect(page.getByRole("heading", { level: 1 }), "angemeldet: Aussage zum Nutzer statt Slogan").toContainText("Hey");
  await expect(page.getByTestId("home-main-action")).toHaveAttribute("href", "/app");
  await expect(page.getByTestId("home-my-tournaments")).toBeVisible();
  await expect(page.getByTestId("home-my-tournament").first()).toContainText("Hallencup Bottrop");
  await expect(page.getByTestId("home-my-tournament").first()).toContainText("Du veranstaltest");
  // Meine Turniere steht VOR dem Kopf (oberste Karte) und liegt im ersten Bild des Handys, nicht hinter der festen Leiste
  const oben = await page.evaluate(() => {
    const t = document.querySelector("[data-testid=home-my-tournaments]")!.getBoundingClientRect();
    const h = document.querySelector("[data-testid=start-hero]")!.getBoundingClientRect();
    const nav = document.querySelector("body > nav")!.getBoundingClientRect();
    return { vorKopf: t.top < h.top, unterkante: t.bottom, leiste: nav.top };
  });
  expect(oben.vorKopf, "Meine Turniere vor dem Kopf").toBe(true);
  expect(oben.unterkante, "ganz sichtbar über der Tab-Leiste").toBeLessThan(oben.leiste);
  await expect(page.locator(".lk-btn-haupt")).toHaveCount(1);
  expect(await zuKlein(page), "Knöpfe, Textlinks, Kartenlinks und Fußzeilenlinks unter 44 x 44 px (angemeldet, 390)").toEqual([]);
  await axeMelden(page, testInfo, "Look-Start angemeldet 390");
  await bild(page, "start-angemeldet", 390);
  await bild(page, "start-angemeldet", 1440);
  await page.setViewportSize({ width: 390, height: 844 });
  await clickReady(page.getByTestId("home-my-tournament").first());
  await expect(page).toHaveURL(new RegExp(`/turniere/${t.id}$`), { timeout: 30_000 });
});

test("Reduzierte Bewegung: keine Übergänge auf Knöpfen und Karten", async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" })).newPage();
  await page.goto("/");
  await expect(page.getByTestId("start-hero")).toBeVisible({ timeout: 60_000 });
  const dauer = await page.locator(".lk-btn").first().evaluate((el) => getComputedStyle(el).transitionDuration);
  expect(dauer.split(",").every((d) => d.trim() === "0s"), `Übergangsdauer ${dauer}`).toBe(true);
});

test("Schalter AUS: die bisherige Startseite, kein Look", async ({ browser }) => {
  await setPlatformSetting("look_start_enabled", false);
  try {
    const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: "light" })).newPage();
    await page.goto("/");
    await expect(page.getByTestId("home-main-action")).toBeVisible({ timeout: 60_000 });
    await expect(page.locator(".lk-hero, [data-look]")).toHaveCount(0);
    await expect(page.getByTestId("home-main-action")).toHaveClass(/btn-primary/);
    expect(await hintergrund(page), "bleibt hell").not.toBe(DUNKEL_BG);
  } finally {
    await setPlatformSetting("look_start_enabled", true);
  }
});
