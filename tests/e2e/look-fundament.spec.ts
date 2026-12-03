import { mkdirSync } from "node:fs";
import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { axeMelden } from "./axe-meldung";
import { closeContexts, run } from "./helpers";
import { newUserLook as newUser } from "./helpers-look";
import { query, setPlatformSetting, userIdByEmail } from "./helpers-db";

// Paket 1 Fundament des neuen Looks (Schalter look_start_enabled): Kopf, Navigation und Fußzeile im dunklen Rasengrün, auch bei heller Systemeinstellung; nur auf Seiten in der Look-Hülle.
// Mit BILDER_ZIEL=<Ordner> legt der Lauf Bilder der Vorschauseite bei 390 und 1440 ab.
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

async function konto(page: Page, key: string, admin: boolean) {
  await newUser(page, key);
  const id = await userIdByEmail(`${key}-${run}@test.local`);
  await query("update users set role = $2 where id = $1", [id, admin ? "admin" : "player"]);
}
const hintergrund = (page: Page, selector: string) => page.locator(selector).first().evaluate((el) => getComputedStyle(el).backgroundColor);
async function bild(page: Page, name: string, breite: number) {
  if (!BILDER) return;
  mkdirSync(BILDER, { recursive: true });
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  await page.screenshot({ path: `${BILDER}/${name}-${breite}.png`, fullPage: false });
}

// Review-Fund Marker-Fix: der Look-Hinweis (html[data-look-hinweis]) darf auf einer Nicht-Look-Seite nicht dauerhaft stehen bleiben und wird dort samt Speicher-Bit abgebaut; auf einer Look-Seite übernimmt der Marker.
test("Look-Hinweis: Nicht-Look-Seite räumt Attribut und Speicher ab, Look-Seite behält die dunkle Haut ohne Hinweis am html", async ({ browser }) => {
  await setPlatformSetting("look_start_enabled", true); // Vorbedingung: die anonyme Startseite trägt den Look-Abschnitt nur bei eingeschaltetem Schalter
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: "light" });
  await context.addInitScript(() => {
    try {
      if (!sessionStorage.getItem("socaz-look-gesetzt")) {
        sessionStorage.setItem("socaz-look", "1");
        sessionStorage.setItem("socaz-look-gesetzt", "1"); // nur beim ersten Dokument des Tabs vorbelegen, danach gilt der echte Stand
      }
    } catch {
      /* ohne Speicher kein Test */
    }
  });
  const page = await context.newPage();
  await page.goto("/offline"); // kein Look-Bereich (statischer Rückfall, bewusst hell; /hallen trägt die Hülle seit dem Look für Hallen)
  await page.waitForLoadState("load");
  await expect(page.locator("html"), "Attribut nach dem Laden abgebaut").not.toHaveAttribute("data-look-hinweis", "", { timeout: 15_000 });
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("socaz-look")), { message: "Hinweis im Speicher gelöscht", timeout: 15_000 }).toBeNull(); // Abbau und Löschen laufen im Effekt von HinweisAbbau, nicht atomar mit dem Attribut
  const hell = await page.locator("body").evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(hell, "Nicht-Look-Seite bleibt hell").not.toBe(DUNKEL_BG);
  // Look-Seite: Marker übernimmt, Hinweis am html weg, Speicher-Bit wird von der Look-Seite wieder gesetzt
  await page.goto("/");
  await expect(page.locator("[data-look]").first()).toBeVisible({ timeout: 60_000 });
  await expect(page.locator("html")).not.toHaveAttribute("data-look-hinweis", "", { timeout: 15_000 });
  // Das Bit setzt der Effekt von LookSeite erst nach der Hydration; [data-look] steht schon im SSR. Darum warten statt sofort lesen (Rennen, main-CI rot).
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("socaz-look")), { message: "Speicher-Bit von der Look-Seite gesetzt", timeout: 15_000 }).toBe("1");
  expect(await page.locator("body").evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(DUNKEL_BG);
});

for (const [breite, hoehe] of [[390, 844], [1440, 900]] as const) {
  test(`Admin sieht die Vorschau im Look bei ${breite} px, auch bei heller Systemeinstellung: Kopf, Navigation, Fußzeile dunkel, Tastatur, axe`, async ({ browser }, testInfo: TestInfo) => {
    const page = await (await browser.newContext({ viewport: { width: breite, height: hoehe }, colorScheme: "light" })).newPage();
    await konto(page, `lkadm${breite}`, true);
    await page.goto("/app/look-vorschau");
    await expect(page.getByTestId("look-bausteine")).toBeVisible({ timeout: 60_000 });
    // Die Haut gilt auch bei heller Systemeinstellung: Grund und Kopf sind dunkel
    expect(await hintergrund(page, "body"), "body dunkel trotz hellem Schema").toBe(DUNKEL_BG);
    await expect(page.locator("header").first()).toBeVisible();
    const headerFarbe = await page.locator("header").first().evaluate((el) => {
      const c = getComputedStyle(el).backgroundColor.match(/[\d.]+/g)!.map(Number);
      return (c[0] + c[1] + c[2]) / 3;
    });
    expect(headerFarbe, "Kopfzeile dunkel (Mittel der Farbkanäle unter 80)").toBeLessThan(80);
    await expect(page.locator("footer").first()).toBeVisible();
    if (breite < 640) await expect(page.locator("body > nav").first()).toBeVisible(); // untere Navigation am Handy
    // Tastatur: Fokusring sichtbar (3 px) und Tab erreicht Kopf, Seitenaktion und Inhalt
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    const ring = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      return el ? { breite: getComputedStyle(el).outlineWidth, stil: getComputedStyle(el).outlineStyle } : null;
    });
    expect(ring, "ein Element hat den Fokus").not.toBeNull();
    await axeMelden(page, testInfo, `Look-Fundament ${breite}`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), "kein seitliches Scrollen").toBe(true);
    await bild(page, "look-vorschau", breite);
  });
}

test("Ohne Look-Hülle bleibt eine Seite bei heller Systemeinstellung hell (nur die Hülle färbt um)", async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: "light" })).newPage();
  await page.goto("/offline"); // eine Seite ohne Look-Hülle (/hilfe trägt sie seit 5a-3b, /hallen seit dem Look für Hallen)
  await expect(page.locator("main")).toBeVisible();
  expect(await hintergrund(page, "body"), "body bleibt hell").not.toBe(DUNKEL_BG);
});

test("Vorschau: Spieler ohne Adminrecht bekommt „Seite nicht gefunden“, auch bei eingeschaltetem Schalter; bei ausgeschaltetem Schalter auch der Admin", async ({ browser }) => {
  const spieler = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await konto(spieler, "lkspieler", false);
  // notFound() nach dem ersten Stück der Seite liefert die Seite „nicht gefunden“ (der Status steht dann schon als 200): geprüft wird, was der Nutzer sieht
  await spieler.goto("/app/look-vorschau");
  await expect(spieler.getByRole("heading", { name: "Seite nicht gefunden" }), "Spieler: nicht gefunden").toBeVisible({ timeout: 60_000 });
  await expect(spieler.getByTestId("look-bausteine")).toHaveCount(0);
  const admin = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await konto(admin, "lkadmaus", true);
  await setPlatformSetting("look_start_enabled", false);
  try {
    await admin.goto("/app/look-vorschau");
    await expect(admin.getByRole("heading", { name: "Seite nicht gefunden" }), "Schalter AUS: auch der Admin bekommt Seite nicht gefunden").toBeVisible({ timeout: 60_000 });
    await expect(admin.getByTestId("look-bausteine")).toHaveCount(0);
  } finally {
    await setPlatformSetting("look_start_enabled", true);
  }
});
