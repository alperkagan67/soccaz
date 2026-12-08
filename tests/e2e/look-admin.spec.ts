import { expect, test, type Browser, type Page } from "@playwright/test";
import { auditPasses, groupEvaluations, summarize, type Evaluated } from "../../src/lib/contrast-audit";
import { axeMelden } from "./axe-meldung";
import { clickReady } from "./flows";
import { closeContexts, closeTestDb, devLogin, newUser, run } from "./helpers";
import { seedAdmin, seedOwner, setPlatformSetting } from "./helpers-db";
import { measurePage } from "./kontrast/messen";

// L9: Admin im neuen Look (Schalter look_start_enabled). AUS = bisherige Navigation und Übersicht; AN = dunkle Haut, Seitenleiste ab 1024 px, Übersicht im Look. Admin 1 und Admin 2 sehen nur ihre Punkte.
// Der Schalter wirkt auf die ganze Anwendung: er geht in jedem Fall wieder AUS (afterAll).
test.describe.configure({ mode: "serial" });
test.setTimeout(240_000);

const DUNKEL = 150; // Summe der Kanäle (Rasengrund 15, 25, 20 liegt weit darunter, jedes Hell weit darüber)

test.beforeAll(async () => {
  await setPlatformSetting("look_start_enabled", false);
});
test.beforeEach(async () => {
  await setPlatformSetting("look_start_enabled", false); // jeder Test beginnt mit AUS (Konten entstehen mit der bisherigen Oberfläche) und schaltet selbst ein
});
test.afterAll(async () => {
  await setPlatformSetting("look_start_enabled", false);
  await closeTestDb();
});
test.afterEach(async ({ browser }) => {
  await closeContexts(browser);
});

async function konto(browser: Browser, key: string, art: "owner" | "admin") {
  await (art === "owner" ? seedOwner(key) : seedAdmin(key));
  const page = await (await browser.newContext()).newPage();
  await devLogin(page, `${key}-${run}@test.local`, `Admin ${key}`, "/admin");
  await expect(page).toHaveURL(/\/admin$/);
  return page;
}

const helligkeit = (farbe: string): number | null => {
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/.exec(farbe);
  if (!m || (m[4] !== undefined && Number(m[4]) === 0)) return null;
  return Number(m[1]) + Number(m[2]) + Number(m[3]);
};
const kein_seitlich = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

async function kontrast(page: Page, name: string, viewport: number, rolle: "admin1" | "admin2", sammeln: Evaluated[]) {
  const res = await measurePage(page, { page: name, role: rolle, scheme: "light", viewport });
  sammeln.push(...res.evaluated);
  for (const f of res.errors) console.log(`[kontrast] ${name}: Messfehler: ${f}`);
}
function auswerten(liste: Evaluated[], was: string) {
  const z = summarize(liste);
  console.log(`[kontrast] ${was}: ${z.total} Messpunkte, ${z.fail} durchgefallen, ${z.unlesbar} unlesbar`);
  for (const g of groupEvaluations(liste).filter((x) => x.example.status === "fail")) {
    const raw = g.example.raw;
    console.log(`[kontrast] ${was}: BEFUND ${raw.page}: ${raw.selector} (${raw.sample.slice(0, 40)}) ${g.example.ratio.toFixed(2)}:1 < ${g.example.limit}:1 (${g.count}x)`);
  }
  expect(liste.length, `${was}: es wurde gemessen`).toBeGreaterThan(0);
  expect(auditPasses(liste), `${was}: Kontrast (Befunde siehe Ausgabe)`).toBe(true);
}

test("Schalter AUS: bisherige Navigation und Übersicht, keine Look-Marker", async ({ browser }) => {
  const owner = await konto(browser, "ladaus", "owner");
  await owner.goto("/admin");
  await expect(owner.getByRole("heading", { name: "Admin", exact: true, level: 1 })).toBeVisible();
  await expect(owner.locator("[data-admin-look]")).toHaveCount(0);
  await expect(owner.locator("[data-look]")).toHaveCount(0);
  await expect(owner.locator("nav[aria-label='Admin-Bereich'].flex-wrap")).toHaveCount(1);
  await expect(owner.locator(".lk-admin-nav")).toHaveCount(0);
});

test("Spieler und Admin 2: Rechte unverändert, auch mit eingeschaltetem Look", async ({ browser }) => {
  // Das Konto entsteht mit Schalter AUS (die geteilten Helfer kennen nur die bisherige Oberfläche des Willkommens), danach schaltet der Test ein.
  const spieler = await (await browser.newContext()).newPage();
  await newUser(spieler, "ladsp");
  await setPlatformSetting("look_start_enabled", true);
  await spieler.goto("/admin");
  await expect(spieler).toHaveURL(/\/app\?hinweis=keine-berechtigung$/);

  const admin2 = await konto(browser, "lada2", "admin");
  await admin2.setViewportSize({ width: 1440, height: 900 });
  await admin2.goto("/admin");
  const nav = admin2.getByRole("navigation", { name: "Admin-Bereich" });
  await expect(nav.getByRole("link", { name: "Nutzer" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Einstellungen" })).toHaveCount(0);
  await expect(nav.getByRole("link", { name: "Beweise" })).toHaveCount(0);
  await admin2.goto("/admin/einstellungen");
  await expect(admin2).toHaveURL(/\/app\?hinweis=keine-berechtigung$/);
});

test("Desktop 1440: Seitenleiste links, aktiver Punkt, dunkel, kein seitliches Scrollen, Kontrast", async ({ browser }) => {
  await setPlatformSetting("look_start_enabled", true);
  const owner = await konto(browser, "ladan", "owner");
  await owner.setViewportSize({ width: 1440, height: 900 });
  const liste: Evaluated[] = [];
  for (const [pfad, name] of [["/admin", "admin-uebersicht"], ["/admin/nutzer", "admin-nutzer"], ["/admin/moderation", "admin-moderation"], ["/admin/protokoll", "admin-protokoll"], ["/admin/finanzen", "admin-finanzen"]] as const) {
    await owner.goto(pfad);
    const nav = owner.getByRole("navigation", { name: "Admin-Bereich" });
    await expect(nav, `${pfad}: Seitenleiste`).toBeVisible({ timeout: 60_000 });
    await expect(owner.locator("[data-look]").first()).toBeAttached();
    expect(helligkeit(await owner.locator("body").evaluate((el) => getComputedStyle(el).backgroundColor)), `${pfad}: dunkel trotz hellem Schema`).toBeLessThan(DUNKEL);
    expect(await kein_seitlich(owner), `${pfad}: kein seitliches Scrollen`).toBe(true);
    // Seitenleiste: schmale Spalte links neben dem Inhalt, alle Punkte untereinander
    const box = await nav.boundingBox();
    const inhalt = await owner.locator("[data-admin-look] > :not(nav)").first().boundingBox();
    expect(box && inhalt && box.x + box.width <= inhalt.x + 1, `${pfad}: Seitenleiste liegt links neben dem Inhalt`).toBe(true);
    expect(box && box.width < 320, `${pfad}: Seitenleiste ist schmal`).toBe(true);
    // aktiver Punkt
    const aktiv = nav.locator("a[aria-current='page']");
    await expect(aktiv, `${pfad}: genau ein aktiver Punkt`).toHaveCount(1);
    await kontrast(owner, name, 1440, "admin1", liste);
  }
  auswerten(liste, "Admin im Look, 1440");
  await owner.goto("/admin/nutzer");
  await expect(owner.getByRole("navigation", { name: "Admin-Bereich" }).locator("a[aria-current='page']")).toHaveText(/Nutzer/);
  // Admin 1 sieht alle fünfzehn Punkte
  await expect(owner.getByRole("navigation", { name: "Admin-Bereich" }).getByRole("link")).toHaveCount(15);
  await axeMelden(owner, test.info(), "look-admin-nutzer-1440");
});

test("Handy 390: Übersicht lesbar, Leiste wie bisher, Aufgaben und Zahlen sichtbar", async ({ browser }) => {
  await setPlatformSetting("look_start_enabled", true);
  const owner = await konto(browser, "ladhy", "owner");
  await owner.setViewportSize({ width: 390, height: 844 });
  await owner.goto("/admin");
  await expect(owner.getByTestId("admin-uebersicht-look")).toBeVisible({ timeout: 60_000 });
  await expect(owner.getByRole("heading", { name: "Admin", exact: true, level: 1 })).toBeVisible();
  await expect(owner.getByRole("region", { name: "Aufgaben" })).toBeVisible();
  await expect(owner.getByRole("region", { name: "Zahlen" })).toBeVisible();
  expect(await kein_seitlich(owner), "kein seitliches Scrollen").toBe(true);
  // unter 1024 px keine Seitenleiste: die Leiste steht über dem Inhalt (volle Breite)
  const nav = owner.getByRole("navigation", { name: "Admin-Bereich" });
  const box = await nav.boundingBox();
  const inhalt = await owner.getByTestId("admin-uebersicht-look").boundingBox();
  expect(box && inhalt && box.y + box.height <= inhalt.y + 1, "Leiste steht über dem Inhalt").toBe(true);
  const liste: Evaluated[] = [];
  await kontrast(owner, "admin-uebersicht", 390, "admin1", liste);
  auswerten(liste, "Admin im Look, 390 (Übersicht)");
  await axeMelden(owner, test.info(), "look-admin-uebersicht-390");
});

test("Sperren mit Grund bleibt im Look bedienbar (Rückfrage, Pflichtfeld)", async ({ browser }) => {
  const owner = await konto(browser, "ladsp2", "owner");
  await owner.setViewportSize({ width: 1440, height: 900 });
  const ziel = await (await browser.newContext()).newPage();
  await newUser(ziel, "ladziel"); // mit Schalter AUS (siehe oben), danach ein
  await setPlatformSetting("look_start_enabled", true);
  await owner.goto(`/admin/nutzer?q=ladziel-${run}`);
  const zeile = owner.getByTestId(`user-ladziel-${run}@test.local`);
  await expect(zeile).toBeVisible({ timeout: 60_000 });
  await clickReady(zeile.getByRole("button", { name: "Sperren" }));
  await expect(owner.getByRole("dialog")).toBeVisible();
  await expect(owner.getByLabel("Grund (wird protokolliert)")).toBeVisible();
  await clickReady(owner.getByRole("button", { name: "Abbrechen" }));
  await expect(owner.getByRole("dialog")).toHaveCount(0);
  await expect(zeile.getByRole("button", { name: "Sperren" })).toBeVisible(); // nichts geändert
});

test("Lesbarkeit: keine Kleintexte unter 14 px, Tippflächen ab 44 px (Nutzer, Moderation, Protokoll, Übersicht; Desktop und Handy)", async ({ browser }) => {
  await setPlatformSetting("look_start_enabled", true);
  const owner = await konto(browser, "ladles", "owner");
  for (const breite of [1440, 390]) {
    await owner.setViewportSize({ width: breite, height: 900 });
    for (const pfad of ["/admin", "/admin/nutzer", "/admin/moderation", "/admin/protokoll"]) {
      await owner.goto(pfad);
      await expect(owner.getByRole("navigation", { name: "Admin-Bereich" })).toBeVisible({ timeout: 60_000 });
      const befund = await owner.evaluate(() => {
        const wurzel = document.querySelector("[data-admin-look]");
        if (!wurzel) return { klein: ["kein Admin-Marker"], flach: [] as string[] };
        const sichtbar = (el: Element) => {
          const r = el.getBoundingClientRect();
          const s = getComputedStyle(el);
          return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none";
        };
        const klein: string[] = [];
        const walker = document.createTreeWalker(wurzel, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          const el = n.parentElement;
          if (!el || !(n.textContent ?? "").trim() || !sichtbar(el) || el.closest(".sr-only, option, script, style, pre")) continue;
          const px = parseFloat(getComputedStyle(el).fontSize);
          if (px < 14) klein.push(`${px}px: ${(n.textContent ?? "").trim().slice(0, 40)} (${el.tagName.toLowerCase()}.${String(el.className).slice(0, 60)})`); // mit Fundstelle (Tag und Klassen), damit ein Fund aus der CI sofort zuzuordnen ist
        }
        const flach: string[] = [];
        for (const el of wurzel.querySelectorAll("a[href], button, select, summary, input:not([type=hidden]):not([type=checkbox]):not([type=radio])")) {
          if (!sichtbar(el) || el.closest(".sr-only")) continue;
          const h = el.getBoundingClientRect().height;
          if (h < 43.5) flach.push(`${Math.round(h)}px: ${(el.textContent ?? el.getAttribute("name") ?? "").trim().slice(0, 40)}`);
        }
        return { klein, flach };
      });
      if (pfad === "/admin/nutzer" && breite === 1440) {
        // die Aktionen einer Person stehen in einer Reihe und sind gleich hoch (Pro-Badge, Veranstalter-Recht)
        const hoehen = await owner.locator("li[data-testid^=\"user-\"]").nth(1).locator("button.btn").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height)));
        expect(new Set(hoehen).size, `Aktionen gleich hoch (${hoehen.join(", ")})`).toBe(1);
      }
      expect(befund.klein, `${pfad} bei ${breite}: Text kleiner als 14 px`).toEqual([]);
      expect(befund.flach, `${pfad} bei ${breite}: Tippfläche niedriger als 44 px`).toEqual([]);
    }
  }
});

test("Teil 2: Nutzerzeilen mit „Mehr“ am Handy, Aktionen offen am Desktop; Protokoll ohne leeres „Vorher und nachher“", async ({ browser }) => {
  const owner = await konto(browser, "ladnz", "owner");
  const ziel = await (await browser.newContext()).newPage();
  await newUser(ziel, "ladnzziel"); // mit Schalter AUS (die geteilten Helfer kennen nur die bisherige Oberfläche), danach ein
  await setPlatformSetting("look_start_enabled", true);
  const zeile = (p: Page) => p.getByTestId(`user-ladnzziel-${run}@test.local`);
  // Handy: zugeklappt, „Mehr“ öffnet die Aktionen (Sperren bleibt mit Rückfrage und Grund bedienbar)
  await owner.setViewportSize({ width: 390, height: 844 });
  await owner.goto(`/admin/nutzer?q=ladnzziel-${run}`);
  await expect(zeile(owner)).toBeVisible({ timeout: 60_000 });
  await expect(zeile(owner).getByRole("button", { name: "Sperren" })).toBeHidden();
  await clickReady(zeile(owner).getByText("Mehr", { exact: true }));
  await expect(zeile(owner).getByRole("button", { name: "Sperren" })).toBeVisible();
  await clickReady(zeile(owner).getByRole("button", { name: "Sperren" }));
  await expect(owner.getByLabel("Grund (wird protokolliert)")).toBeVisible();
  await clickReady(owner.getByRole("button", { name: "Abbrechen" }));
  // Desktop: Aktionen stehen offen, „Mehr“ ist nicht da
  await owner.setViewportSize({ width: 1440, height: 900 });
  await owner.goto(`/admin/nutzer?q=ladnzziel-${run}`);
  await expect(zeile(owner).getByRole("button", { name: "Sperren" })).toBeVisible({ timeout: 60_000 });
  await expect(zeile(owner).getByText("Mehr", { exact: true })).toBeHidden();
  // Protokoll: Einträge ohne Inhalt zeigen kein „Vorher und nachher“; die Kennung eines Schlüssels steht vollständig
  await owner.goto("/admin/protokoll?q=look_start_enabled");
  await expect(owner.getByRole("navigation", { name: "Admin-Bereich" })).toBeVisible({ timeout: 60_000 });
  for (const eintrag of await owner.locator("li.lk-admin-zeile-protokoll").all()) {
    const hatDiff = (await eintrag.locator("details.lk-admin-diff").count()) > 0;
    if (hatDiff) expect((await eintrag.locator("pre").innerText()).replace(/s/g, ""), "Diff mit Inhalt").not.toBe('{"vorher":null,"nachher":null}');
  }
});

// Bilder für die Abnahme (nur mit BILDER_ZIEL=<Ordner>; sonst übersprungen): Desktop Übersicht, Nutzer, Moderation, Protokoll; Handy Übersicht.
test("Bilder für die Abnahme (nur mit BILDER_ZIEL)", async ({ browser }) => {
  const ziel = process.env.BILDER_ZIEL;
  test.skip(!ziel, "ohne BILDER_ZIEL keine Bilder");
  const { mkdirSync } = await import("node:fs");
  mkdirSync(ziel!, { recursive: true });
  const owner = await konto(browser, "ladbild", "owner");
  await setPlatformSetting("look_start_enabled", true);
  for (const [pfad, name, breite] of [["/admin", "uebersicht", 1440], ["/admin/nutzer", "nutzer", 1440], ["/admin/moderation", "moderation", 1440], ["/admin/protokoll", "protokoll", 1440], ["/admin", "uebersicht", 390], ["/admin/nutzer", "nutzer", 390]] as const) {
    await owner.setViewportSize({ width: breite, height: 900 });
    await owner.goto(pfad);
    await expect(owner.getByRole("navigation", { name: "Admin-Bereich" })).toBeVisible({ timeout: 60_000 });
    await owner.addStyleTag({ content: "nextjs-portal{display:none!important}" });
    await owner.waitForTimeout(400);
    await owner.screenshot({ path: `${ziel}/l9-${name}-${breite}.png`, fullPage: true });
  }
});
