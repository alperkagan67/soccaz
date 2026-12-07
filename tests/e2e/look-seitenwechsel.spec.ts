import { expect, test, type Page } from "@playwright/test";
import { closeContexts, closeTestDb, run, seedUser } from "./helpers";
import { query, setPlatformSetting } from "./helpers-db";

// Nach einem Seitenwechsel im Browser bleibt die vorige Seite versteckt im Dokument (Activity). Regeln, die „gibt es auf der Seite …?“ prüfen, dürfen sie nicht mehr sehen:
// Die Zielseite muss danach genauso aussehen wie frisch geladen. Als Gast, neuer Look, Handy und Rechner.
let teamPfad = "";
let spielPfad = "";

test.beforeAll(async () => {
  await setPlatformSetting("look_start_enabled", true);
  const chef = await seedUser(`wechsel-${run}`);
  const teams: string[] = [];
  for (const k of ["a", "b"]) {
    const [t] = await query<{ id: string }>("insert into teams (name, slug, city, created_by) values ($1, $2, 'Essen', $3) returning id", [`Wechsel ${k} ${run}`, `wechsel-${k}-${run}`.toLowerCase(), chef]);
    teams.push(t.id);
  }
  const [spiel] = await query<{ id: string }>(
    "insert into matches (home_team_id, away_team_id, starts_at, duration_min, status, kind, visibility) values ($1, $2, now() + interval '3 days', 60, 'confirmed', 'team', 'public') returning id",
    teams,
  );
  teamPfad = `/teams/wechsel-a-${run}`.toLowerCase();
  spielPfad = `/spiele/${spiel.id}`;
});
test.afterAll(async () => {
  await setPlatformSetting("look_start_enabled", false);
  await closeTestDb();
});
test.afterEach(async ({ browser }) => {
  await closeContexts(browser);
});

/** Alles, was die geprüften Regeln verändern: Kopf-Knopf, Mitte der unteren Leiste, Breite, Fußzeilen, Installationshinweis. */
const stand = (page: Page) =>
  page.evaluate(() => {
    const sichtbar = (s: string) => [...document.querySelectorAll(s)].filter((e) => !e.closest('[style*="display: none"], [hidden]')); // [hidden]: Reste vom Streamen
    const stil = (s: string, eigenschaft: string) => sichtbar(s).map((e) => getComputedStyle(e).getPropertyValue(eigenschaft));
    return {
      anmelden: stil('header a[href^="/anmelden"]', "background-color"),
      mitte: stil("nav.fixed a.bg-accent", "background-color"),
      breite: stil("main", "max-width"),
      fusszeilen: stil("body > footer", "display"),
      installation: stil('aside[aria-label="App installieren"]', "display"),
    };
  });

/**
 * Das Streaming ist zu Ende, wenn kein Zwischenlager von React mehr im Dokument steht (<div hidden id="S:n">). Solange es steht, liegen Fußzeile und untere Leiste dort versteckt:
 * "load" wartet darauf nicht. Wer davor liest, hält die unfertige Seite für den Sollwert (Fehlerbild in #737: soll fusszeilen [] statt ['none'], danach nie gleich).
 */
// Begrenzt je Fall und ohne Abbruch: Team- und Spielseite warten bis 20 s (das Streaming endet dort immer); auf Fehlerseiten (404) bleibt ein Teil des Zwischenlagers dauerhaft stehen
// (gemessen im Lauf mit #737-Stand), dort reichen 6 s, danach gilt der Sollwert beider Seiten gleich. Ein zu knapp gewähltes Limit macht den Test rot, nie grün (Vergleich bleibt streng).
const STREAMING_MS = { seite: 20_000, fehlerseite: 6_000 } as const;
const streamingFertig = (page: Page, grenze: number) => page.waitForFunction(() => !document.querySelector('[id^="S:"][hidden]'), undefined, { timeout: grenze }).catch(() => undefined);

/** Stand lesen, erst wenn das Streaming fertig ist und zwei Lesungen hintereinander gleich sind (keine Erwartung gelockert: der Vergleich bleibt streng). */
async function lesen(page: Page, grenze: number) {
  await streamingFertig(page, grenze);
  let letzter = JSON.stringify(await stand(page));
  for (let i = 0; i < 20; i++) {
    await page.waitForTimeout(150);
    await streamingFertig(page, grenze);
    const jetzt = JSON.stringify(await stand(page));
    if (jetzt === letzter) return JSON.parse(jetzt) as Awaited<ReturnType<typeof stand>>;
    letzter = jetzt;
  }
  return JSON.parse(letzter) as Awaited<ReturnType<typeof stand>>;
}

async function geladen(page: Page, pfad: string) {
  await expect(page).toHaveURL((u) => u.pathname === pfad, { timeout: 60_000 });
  await expect(page.locator("h1:visible").first()).toBeVisible({ timeout: 60_000 });
}

// iPhone-Kennung: nur so erscheint ohne Browser-Ereignis der Installationshinweis, den die Fehlerseite ausblendet
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

const faelle = [
  { name: "Teamseite nach Teams", von: () => teamPfad, nach: "/teams", rest: "[data-teamseite]", streamingMs: STREAMING_MS.seite },
  { name: "Spielseite nach Livescore", von: () => spielPfad, nach: "/spiele", rest: "h1.sr-only", streamingMs: STREAMING_MS.seite },
  { name: "Fehlerseite nach Start", von: () => "/teams/gibt-es-nicht", nach: "/", rest: "[data-fehlerseite]", kennung: IPHONE, streamingMs: STREAMING_MS.fehlerseite },
];
const fenster = [
  { name: "390", viewport: { width: 390, height: 844 } },
  { name: "1280", viewport: { width: 1280, height: 800 } },
];

for (const fall of faelle) {
  test(`${fall.name}: nach dem Wechsel im Browser wie frisch geladen`, async ({ browser }) => {
    test.setTimeout(240_000);
    for (const f of fenster) {
      const context = await browser.newContext({ viewport: f.viewport, userAgent: fall.kennung });
      if (fall.kennung) {
        // der Installationshinweis kommt erst ab dem zweiten Besuch (Backlog 378): ein Vorbesuch, damit der Fall ihn überhaupt sieht
        const vorbesuch = await context.newPage();
        await vorbesuch.goto(fall.nach);
        await vorbesuch.waitForLoadState("networkidle"); // erst wenn die Seite den Besuch gezählt hat
        await vorbesuch.close();
      }
      const frisch = await context.newPage();
      await frisch.goto(fall.nach);
      await geladen(frisch, fall.nach);
      await frisch.waitForLoadState("load");
      if (fall.kennung) await expect(frisch.locator('aside[aria-label="App installieren"]')).toBeVisible();
      const soll = await lesen(frisch, fall.streamingMs);

      const page = await context.newPage();
      await page.goto(fall.von());
      await expect(page.locator(fall.rest).first()).toBeAttached({ timeout: 60_000 });
      await page.waitForLoadState("load");
      await page.waitForTimeout(3000); // wie ein Mensch: erst wenn die Seite fertig und bedienbar ist
      await page.evaluate((ziel) => (window as unknown as { next: { router: { push: (u: string) => void } } }).next.router.push(ziel), fall.nach); // Wechsel ohne Neuladen
      await geladen(page, fall.nach);
      await expect.poll(() => lesen(page, fall.streamingMs), { message: `${fall.name} ${f.name}`, timeout: 90_000 }).toEqual(soll);
      // Voraussetzung des Falls: die vorige Seite steht noch (versteckt) im Dokument, sonst würde hier nichts geprüft
      await expect(page.locator(fall.rest).first()).toBeAttached();
      await expect(page.locator(fall.rest).first()).toBeHidden();
    }
  });
}

// Backlog 633: Wechsel, bevor die Ausgangsseite bedienbar ist (kein Warten): die Fußzeile der Hülle muss sichtbar bleiben, die alte ausgeblendet.
test("Wechsel direkt nach dem Laden: die neue Fußzeile bleibt sichtbar", async ({ browser }) => {
  test.setTimeout(240_000);
  for (const [von, nach] of [[teamPfad, "/teams"], [spielPfad, "/spiele"]]) {
    for (let i = 0; i < 2; i++) {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
      const page = await context.newPage();
      await page.goto(von);
      await page.waitForLoadState("load");
      // sofort wechseln; nimmt der Router den Auftrag noch nicht an, kurz danach noch einmal (ohne zu warten, bis alles bedienbar ist)
      await expect(async () => {
        await page.evaluate((ziel) => (window as unknown as { next?: { router?: { push: (u: string) => void } } }).next?.router?.push(ziel), nach);
        await expect(page).toHaveURL((u) => u.pathname === nach, { timeout: 5_000 });
      }).toPass({ timeout: 60_000, intervals: [200] });
      await expect(page.locator("h1:visible").first()).toBeVisible({ timeout: 60_000 });
      await page.waitForTimeout(2000); // das Verstecken geschieht beim Umschalten und bliebe stehen
      await expect(page.locator("main [data-look-fuss]:visible"), `${von} -> ${nach}`).toHaveCount(1);
      await expect(page.locator("body > footer")).toBeHidden();
    }
  }
});
