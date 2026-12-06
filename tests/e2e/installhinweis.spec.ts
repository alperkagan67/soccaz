import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { clickReady } from "./flows";
import { createTeam, newUser, run, teamIdByName } from "./helpers";
import { query, setPlatformSetting } from "./helpers-db";

// Backlog 378: der Installationshinweis kommt erst beim zweiten Besuch, steht nach dem Seiteninhalt (verdeckt nichts), nie in Anmelden/Willkommen; schließbar und gemerkt, Knöpfe mindestens 44 px.
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
const hinweis = (page: Page) => page.getByRole("complementary", { name: "App installieren" });

async function besuch(context: BrowserContext, pfad = "/turniere") {
  const page = await context.newPage(); // neuer Tab: neue Sitzung, also ein neuer Besuch
  await page.goto(pfad);
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible({ timeout: 60_000 });
  return page;
}

async function gross(page: Page, name: string) {
  const box = (await hinweis(page).getByRole("button", { name }).boundingBox())!;
  expect(box.height, `${name}: Höhe`).toBeGreaterThanOrEqual(43.5);
  expect(box.width, `${name}: Breite`).toBeGreaterThanOrEqual(43.5);
}

test("iPhone: erst beim zweiten Besuch, nach dem Inhalt, nicht beim Anmelden; Schließen bleibt gemerkt", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, userAgent: IPHONE });
  const erster = await besuch(context);
  await erster.waitForLoadState("networkidle");
  await expect(hinweis(erster)).toHaveCount(0);

  const anmelden = await besuch(context, "/anmelden");
  await anmelden.waitForLoadState("networkidle");
  await expect(hinweis(anmelden), "nie während des Anmeldens").toHaveCount(0);

  const page = await besuch(context);
  await expect(hinweis(page)).toBeVisible({ timeout: 60_000 });
  const titel = (await page.getByRole("heading", { level: 1 }).first().boundingBox())!;
  expect((await hinweis(page).boundingBox())!.y, "steht nach dem Inhalt, nicht über dem Seitenanfang").toBeGreaterThan(titel.y + titel.height);
  await hinweis(page).evaluate((e) => e.scrollIntoView({ block: "center" })); // lässt sich frei über die untere Leiste holen
  const box = (await hinweis(page).boundingBox())!;
  const nav = (await page.locator("body > nav, nav.fixed").last().boundingBox())!;
  expect(box.y + box.height, "über der unteren Leiste").toBeLessThanOrEqual(nav.y + 1);
  await gross(page, "Hinweis schließen");
  await clickReady(hinweis(page).getByRole("button", { name: "Hinweis schließen" }));
  await expect(hinweis(page)).toHaveCount(0);
  expect(await page.evaluate(() => document.activeElement !== document.body && Boolean(document.activeElement?.closest("main"))), "der Fokus geht nach dem Schließen nicht verloren").toBe(true);

  const danach = await besuch(context);
  await danach.waitForLoadState("networkidle");
  await expect(hinweis(danach)).toHaveCount(0);
  await context.close();
});

// Erstnutzer-Test: der fest liegende Hinweis verdeckte bei 390 px die Hauptaktion im ersten Bild. Er darf weder Text noch Bedienelemente der Seite verdecken.
test("der Hinweis verdeckt auf Gesuchseite und Turnierliste keinen Inhalt (390 px, mehrere Höhen)", async ({ browser }) => {
  const captain = await (await browser.newContext()).newPage();
  await newUser(captain, "ihverd");
  await createTeam(captain, `Verdeckt FC ${run}`);
  const team = await teamIdByName(`Verdeckt FC ${run}`);
  const [anfrage] = await query<{ id: string }>("insert into match_requests (team_id, city, starts_at, duration_min, strength, visibility, status) values ($1, 'Essen', now() + interval '8 days', 60, 3, 'public', 'open') returning id", [team]);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, userAgent: IPHONE });
  await besuch(context);
  for (const pfad of [`/suche/${anfrage.id}`, "/turniere"]) {
    const page = await besuch(context, pfad);
    await expect(hinweis(page), pfad).toBeVisible({ timeout: 60_000 });
    if (pfad.startsWith("/suche/")) await expect(page.getByRole("main").getByRole("link", { name: /Anmelden und .*annehmen/ })).toBeVisible();
    // mehrere Höhen: auf kurzen Seiten träfe ein fest liegender Hinweis sonst zufällig keinen Inhalt
    for (const hoehe of [844, 667, 568, 480, 400]) {
      await page.setViewportSize({ width: 390, height: hoehe });
      const verdeckt = await hinweis(page).evaluate((karte) => {
        window.scrollTo(0, 0);
        const k = karte.getBoundingClientRect();
        return [...document.querySelectorAll("main h1, main p, main a, main button, main input, main select")]
          .filter((e) => !karte.contains(e) && e.getClientRects().length > 0)
          .filter((e) => {
            const r = e.getBoundingClientRect();
            return r.bottom > k.top + 1 && r.top < k.bottom - 1 && r.right > k.left && r.left < k.right;
          })
          .map((e) => (e.textContent ?? "").trim().slice(0, 40));
      });
      expect(verdeckt, `${pfad} bei 390 x ${hoehe}`).toEqual([]);
    }
    await page.close();
  }
  await context.close();
});

// Kombi-Lauf 2: am Seitenende lag der Hinweis im neuen Look zum Teil hinter der festen unteren Leiste (der freigehaltene Platz stand davor)
for (const look of [false, true]) {
  test(`ganz nach unten gescrollt liegt nichts über dem Hinweis (${look ? "neuer" : "alter"} Look)`, async ({ browser }) => {
    await setPlatformSetting("look_start_enabled", look);
    try {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, userAgent: IPHONE });
      await besuch(context);
      for (const pfad of ["/turniere", "/suche"]) {
        const page = await besuch(context, pfad);
        await expect(hinweis(page), pfad).toBeVisible({ timeout: 60_000 });
        for (const hoehe of [844, 667]) {
          await page.setViewportSize({ width: 390, height: hoehe });
          await expect
            .poll(
              () =>
                hinweis(page).evaluate((karte) => {
                  window.scrollTo(0, document.documentElement.scrollHeight);
                  const k = karte.getBoundingClientRect();
                  return [[k.left + 8, k.top + 8], [k.right - 8, k.top + 8], [k.left + 8, k.bottom - 8], [k.right - 8, k.bottom - 8], [k.left + k.width / 2, k.bottom - 4]]
                    .map(([x, y]) => document.elementFromPoint(x, y))
                    .filter((el) => !el || !karte.contains(el))
                    .map((el) => el?.tagName ?? "außerhalb");
                }),
              { message: `${pfad} bei 390 x ${hoehe}` },
            )
            .toEqual([]);
        }
        await page.close();
      }
      await context.close();
    } finally {
      await setPlatformSetting("look_start_enabled", false);
    }
  });
}

test("nach dem Beitritt über das Einfüge-Feld kommt der Hinweis schon beim ersten Besuch", async ({ browser }) => {
  const captain = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await newUser(captain, "ihcap");
  await createTeam(captain, `Hinweis FC ${run}`);
  const team = await teamIdByName(`Hinweis FC ${run}`);
  const token = `ih${run}`.replace(/[^A-Za-z0-9_-]/g, "").padEnd(22, "x").slice(0, 22);
  await query("insert into invites (token, team_id, created_by, expires_at) values ($1, $2, (select created_by from teams where id = $2), now() + interval '7 days')", [token, team]);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, userAgent: IPHONE });
  const page = await context.newPage();
  await newUser(page, "ihneu");
  await page.goto("/app/privatspiel/neu");
  await page.getByLabel("Einladungslink eines Teams einfügen").fill(`${new URL(page.url()).origin}/einladung/${token}`);
  await clickReady(page.getByRole("button", { name: "Link prüfen" }));
  await clickReady(page.getByRole("button", { name: "Beitreten" }));
  await page.waitForURL((url) => url.searchParams.get("beigetreten") === "1", { timeout: 60_000 });
  await expect(hinweis(page), "nach dem Beitritt sichtbar").toBeVisible({ timeout: 30_000 });
  await context.close();
});

test("Android: „Installieren“ und Schließen sind groß genug", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await besuch(context);
  const page = await besuch(context);
  await expect
    .poll(async () => {
      await page.evaluate(() => window.dispatchEvent(new Event("beforeinstallprompt"))); // der Browser meldet sich im Test nicht selbst
      return hinweis(page).count();
    }, { timeout: 30_000 })
    .toBe(1);
  await gross(page, "Installieren");
  await gross(page, "Hinweis schließen");
  // Backlog 582: im Hinweis ist nichts gefüllt, sonst stünde neben der Hauptaktion der Seite eine zweite
  const gefuellt = await hinweis(page).evaluate((karte) => {
    const probe = document.body.appendChild(document.createElement("div"));
    probe.style.background = "var(--accent)";
    const akzent = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return [...karte.querySelectorAll("button, a")].filter((e) => getComputedStyle(e).backgroundColor === akzent).map((e) => (e.textContent ?? "").trim());
  });
  expect(gefuellt).toEqual([]);
  await context.close();
});
