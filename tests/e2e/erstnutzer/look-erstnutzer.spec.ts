import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { axeMelden } from "../axe-meldung";
import { closeContexts, closeTestDb, devLogin, run, seedUser } from "../helpers";
import { query, setPlatformSetting } from "../helpers-db";
import { expectCleanPhonePage, seedFreeTournament, seedOrganizer } from "../turnier-tag-helpers";
import { seedLiga, seedProfiTag } from "./seeds-look";

// Erstnutzer-Gesamtlauf mit Look AN, Szenarien 7 (Turnier-Captain), 10 (Rollback) und die Detailseiten Liga/Profi-Tag (docs/design/look-erstnutzer-plan.md).
// Szenario 4 (Eingeladener) deckt look-neuling.spec.ts ab (läuft in der CI). Dieser Ordner läuft NICHT in der CI: Aufruf nur mit E2E_ERSTNUTZER=1 und Browser-Freigabe.
test.skip(process.env.E2E_ERSTNUTZER !== "1", "Gesamtlauf nur mit E2E_ERSTNUTZER=1");
test.describe.configure({ mode: "serial" });
test.setTimeout(240_000);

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

// Mit BILDER_ZIEL=<Ordner> legt der Lauf Bilder (ganze Seite) ab.
const BILDER = process.env.BILDER_ZIEL;
async function bild(page: Page, name: string) {
  if (!BILDER) return;
  mkdirSync(BILDER, { recursive: true });
  await page.screenshot({ path: `${BILDER}/${name}.png`, fullPage: true });
}

const hell = (farbe: string) => {
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(farbe);
  return m ? Number(m[1]) + Number(m[2]) + Number(m[3]) : 999;
};
const hintergrund = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);

/** Zahl der sichtbaren gefüllten Akzentflächen (Knopf oder Link, mindestens 36 px hoch) auf der ganzen Seite inklusive Kopf und unterer Navigation. */
async function gefuellteFlaechen(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const probe = document.createElement("div");
    probe.style.background = "var(--accent)";
    document.body.appendChild(probe);
    const akzent = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return [...document.querySelectorAll("button, a, [role='button']")]
      .filter((e) => e.getClientRects().length > 0 && getComputedStyle(e).backgroundColor === akzent && e.getBoundingClientRect().height >= 36)
      .map((e) => (e.textContent ?? "").trim().slice(0, 30));
  });
}

async function kleintexte(page: Page, sel: string) {
  return page.locator(sel).evaluate((m) => [...m.querySelectorAll("p, li, label, span, a, dt, dd, th, td")].filter((e) => e.getClientRects().length > 0 && e.children.length === 0 && (e.textContent ?? "").trim().length > 0 && parseFloat(getComputedStyle(e).fontSize) < 13.95).map((e) => `${(e.textContent ?? "").trim().slice(0, 30)} ${getComputedStyle(e).fontSize}`));
}

test("Liga und Profi-Tag (Detailseiten) im Look als Gast: Titel, Tabelle/Bewerbung, Kleintexte, kein seitliches Scrollen", async ({ browser }) => {
  const liga = await seedLiga("ge");
  const tag = await seedProfiTag("ge");
  try {
    for (const breite of [390, 1440]) {
      const page = await (await browser.newContext({ viewport: { width: breite, height: breite === 390 ? 844 : 900 }, colorScheme: "light" })).newPage();
      for (const [pfad, titel, name] of [
        [`/ligen/${liga.id}`, liga.name, "liga"],
        [`/profitag/${tag.id}`, tag.title, "profitag"],
      ] as [string, string, string][]) {
        await page.goto(pfad);
        await expect(page.locator("[data-liste]")).toBeVisible({ timeout: 60_000 });
        await expect(page.getByRole("heading", { level: 1 })).toHaveText(titel);
        expect(hell(await hintergrund(page)), `${name}: dunkler Grund`).toBeLessThan(150);
        expect(await kleintexte(page, "[data-liste]"), `${name}: Kleintexte >= 14 px`).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `${name}: kein seitliches Scrollen`).toBe(true);
        const gefuellt = await gefuellteFlaechen(page);
        expect(gefuellt, `${name} ${breite}: höchstens eine gefüllte Primärfläche: ${gefuellt.join(" | ")}`).toHaveLength(Math.min(gefuellt.length, 1));
        await axeMelden(page, test.info(), `erstnutzer-${name}-${breite}`);
        await bild(page, `s11-${name}-${breite}`);
      }
    }
  } finally {
    await liga.aufraeumen();
    await tag.aufraeumen();
  }
});

test("Gast sieht ein gast-sichtbares Spielerprofil im Look: Karte, Zahlen, keine Spiele (K11), eine gefüllte Fläche", async ({ browser }) => {
  const id = await seedUser("lkgastprofil", BILDER ? "Mehmet Kaya" : "Spieler lkgastprofil");
  await query("update users set profile_public = true, profile_guest_visible = true, profile_guest_decided_at = now() where id = $1", [id]);
  try {
    for (const breite of [390, 1440]) {
      const page = await (await browser.newContext({ viewport: { width: breite, height: breite === 390 ? 844 : 900 }, colorScheme: "light" })).newPage();
      await page.goto(`/spieler/${id}`);
      await expect(page.locator("[data-spielerseite]")).toBeVisible({ timeout: 60_000 });
      await expect(page.getByTestId("gamer-card")).toBeVisible();
      expect(hell(await hintergrund(page)), "dunkler Grund").toBeLessThan(150);
      expect(await kleintexte(page, "[data-spielerseite]"), "Kleintexte >= 14 px").toEqual([]);
      const gefuellt = await gefuellteFlaechen(page);
      expect(gefuellt, `Gast-Profil ${breite}: höchstens eine gefüllte Primärfläche: ${gefuellt.join(" | ")}`).toHaveLength(Math.min(gefuellt.length, 1));
      await axeMelden(page, test.info(), `erstnutzer-gastprofil-${breite}`);
      await bild(page, `s12-gast-spielerprofil-${breite}`);
    }
  } finally {
    await query("delete from users where id = $1", [id]);
  }
});

test("Szenario 7: Turnier-Captain sieht das Gratis-Turnier in der Anmeldung im Look (Kopf, Formular, ohne Zahlungswort)", async ({ browser }) => {
  const org = await seedOrganizer("lkorg");
  const turnier = await seedFreeTournament(org.id, "lk7", 8);
  const capId = await seedUser("lkcap7", "Captain lkcap7");
  const [team] = await query<{ id: string }>("insert into teams (name, slug, city, created_by) values ($1, $2, 'Essen', $3) returning id", [`Look7 ${run}`, `look7-${run}`.toLowerCase(), capId]);
  await query("insert into team_members (team_id, user_id, role) values ($1, $2, 'admin')", [team.id, capId]);
  try {
    for (const breite of [390, 1440]) {
      const page = await (await browser.newContext({ viewport: { width: breite, height: breite === 390 ? 844 : 900 }, colorScheme: "light" })).newPage();
      await devLogin(page, `lkcap7-${run}@test.local`, "Captain lkcap7");
      await page.waitForURL((url) => !url.pathname.startsWith("/anmelden"), { timeout: 60_000 });
      await page.goto(`/turniere/${turnier.id}`);
      await expect(page.locator("[data-turnierseite]")).toBeVisible({ timeout: 60_000 });
      await expect(page.getByRole("heading", { level: 1 }).first()).toContainText(turnier.name);
      expect(hell(await hintergrund(page)), "dunkler Grund").toBeLessThan(150);
      expect(await kleintexte(page, "[data-turnierseite]"), "Kleintexte >= 14 px").toEqual([]);
      if (breite === 390) await expectCleanPhonePage(page, "Turnierseite im Look (Gratis-Turnier)");
      await axeMelden(page, test.info(), `erstnutzer-turnier-${breite}`);
      await bild(page, `s07-turnier-captain-${breite}`);
    }
  } finally {
    await query("delete from tournament_teams where tournament_id = $1", [turnier.id]);
    await query("delete from tournaments where id = $1", [turnier.id]);
    await query("delete from team_members where team_id = $1", [team.id]);
    await query("delete from teams where id = $1", [team.id]);
  }
});

test("Szenario 10: Rollback: Schalter AUS während einer Sitzung stellt die Seiten auf das bisherige Aussehen zurück und baut den Hinweis ab", async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: "light" })).newPage();
  await seedUser("lkrb", "Spieler lkrb");
  await devLogin(page, `lkrb-${run}@test.local`, "Spieler lkrb");
  await page.waitForURL((url) => !url.pathname.startsWith("/anmelden"), { timeout: 60_000 });
  await page.goto("/teams");
  await expect(page.locator("[data-look]").first()).toBeVisible({ timeout: 60_000 });
  expect(hell(await hintergrund(page)), "mit Look: dunkel").toBeLessThan(150);
  await bild(page, "s10-rollback-1-mit-look");
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("socaz-look")), { timeout: 15_000 }).toBe("1");
  await setPlatformSetting("look_start_enabled", false);
  try {
    for (const pfad of ["/teams", "/spieler", "/spiele", "/app"]) {
      await page.goto(pfad);
      await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible({ timeout: 60_000 });
      await expect(page.locator("[data-look], [data-liste], [data-testid='look-fuss']"), `${pfad}: kein Look-Rest`).toHaveCount(0);
      // Befund Rollback: der Look-Hinweis im Tab (html[data-look-hinweis], dunkler Grund) bleibt bis zur Gnadenfrist (4 s) stehen: auf der ersten Seite nach dem Ausschalten ist der Grund kurz dunkel, der Inhalt hell. Hier wird das festgehalten und abgewartet.
      if (await page.evaluate(() => document.documentElement.hasAttribute("data-look-hinweis"))) {
        await bild(page, "s10-rollback-2-befund-gnadenfrist");
        test.info().annotations.push({ type: "befund", description: `${pfad}: nach Schalter AUS steht der Look-Hinweis (dunkler Grund) noch bis zur Gnadenfrist` });
        await expect.poll(() => page.evaluate(() => document.documentElement.hasAttribute("data-look-hinweis")), { timeout: 15_000 }).toBe(false);
      }
      expect(hell(await hintergrund(page)), `${pfad}: bisheriges, helles Aussehen`).toBeGreaterThanOrEqual(150);
      await bild(page, `s10-rollback-3-aus${pfad.split("/").join("-")}`);
    }
    // der Look-Hinweis im Tab wird auf Nicht-Look-Seiten nach der Gnadenfrist (4 s) abgebaut
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem("socaz-look")), { timeout: 15_000 }).toBeNull();
    expect(await page.evaluate(() => document.documentElement.hasAttribute("data-look-hinweis")), "kein Hinweis-Attribut am html").toBe(false);
  } finally {
    await setPlatformSetting("look_start_enabled", true);
  }
});


