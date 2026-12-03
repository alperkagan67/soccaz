import { expect, test, type Browser } from "@playwright/test";
import { clickReady } from "./flows";
import { newUserLook } from "./helpers-look";
import { closeContexts, closeTestDb, run } from "./helpers";
import { query, setPlatformSetting } from "./helpers-db";
import { aktionsZaehler, L11_FENSTER, messeSeite, pruefeSeite, sammleFehler } from "./l11-pruefpunkte";

// L11 Reihe 3 (Veranstalter), Look AN: D1 Turnier anlegen (bis zum Assistenten), D1c wie werde ich Veranstalter. Höchstzahlen aus docs/ux/erstnutzer-ziele.md.
// D1b (frischer Veranstalter, mit Anmeldung und Willkommen) fehlt hier noch.
test.setTimeout(180_000);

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

const neueSeite = async (browser: Browser, f: (typeof L11_FENSTER)[number]) =>
  (await browser.newContext({ viewport: { width: f.width, height: f.height }, colorScheme: "light" })).newPage();

for (const f of L11_FENSTER) {
  test(`D1 Turnier anlegen: von der Startseite bis zum Assistenten (${f.name})`, async ({ browser }) => {
    const page = await neueSeite(browser, f);
    await newUserLook(page, `l11d1${f.name}`);
    await query("update users set is_organizer = true where email = $1", [`l11d1${f.name}-${run}@test.local`]);
    const fehler = sammleFehler(page);
    await page.goto("/");

    const d1 = aktionsZaehler("D1", 3);
    await d1.tu("Turnier veranstalten", () => clickReady(page.getByRole("main").getByRole("link", { name: "Turnier veranstalten", exact: true })));
    await expect(page.getByRole("heading", { level: 1, name: "Turnier anlegen" })).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId("organizer-info")).toHaveCount(0);
    d1.pruefe();
    // Bekannte Funde (Backlog 474, 475) sind ausgenommen und stehen unten je in einem eigenen test.fail.
    await pruefeSeite(page, `Turnier anlegen ${f.name}`, { gefuellt: f.name === "handy", kleintexte: "alle" });
    await page.goto("/turniere");
    await expect(page.getByTestId("turnier-anlegen")).toBeVisible();
    await pruefeSeite(page, `Turniere ${f.name}`, { gefuellt: f.name === "handy" });
    expect(fehler.liste()).toEqual([]);
  });

  test(`D1c Spieler ohne Freischaltung erfährt, wie er Veranstalter wird (${f.name})`, async ({ browser }) => {
    const page = await neueSeite(browser, f);
    await newUserLook(page, `l11d1c${f.name}`);
    const fehler = sammleFehler(page);
    await page.goto("/turniere");
    await expect(page.getByTestId("turnier-anlegen")).toHaveCount(0);

    const d1c = aktionsZaehler("D1c", 4);
    await d1c.tu("So wirst du Veranstalter", () => clickReady(page.getByTestId("veranstalter-hinweis").getByRole("link", { name: "So wirst du Veranstalter" })));
    await expect(page).toHaveURL(/\/kontakt$/);
    d1c.pruefe();
    await pruefeSeite(page, `Kontakt ${f.name}`, { dunkel: true }); // Backlog 476
    expect(fehler.liste()).toEqual([]);
  });

  // Bekannt rot. Wird ein Fund behoben, meldet Playwright „unerwartet bestanden“: dann das test.fail und die Ausnahme oben entfernen.
  for (const [nummer, was, pruefung] of [
    [474, "Turnier anlegen: höchstens eine gefüllte Hauptaktion", (m: Awaited<ReturnType<typeof messeSeite>>) => expect(m.gefuellt.length).toBeLessThanOrEqual(1)],
    [475, "Turnier anlegen: Text mindestens 14 px", (m: Awaited<ReturnType<typeof messeSeite>>) => expect(m.kleintexte).toEqual([])],
  ] as const) {
    test(`Backlog ${nummer} ${was} (${f.name})`, async ({ browser }) => {
      const page = await neueSeite(browser, f);
      await newUserLook(page, `l11b${nummer}${f.name}`);
      await query("update users set is_organizer = true where email = $1", [`l11b${nummer}${f.name}-${run}@test.local`]);
      await page.goto("/app/turniere/neu");
      await expect(page.getByLabel("Name des Turniers")).toBeVisible({ timeout: 60_000 });
      const m = await messeSeite(page);
      // 474 zeigt sich nur am Handy (untere Leiste mit gefülltem Mittelknopf); am Desktop muss die Prüfung bestehen.
      test.fail(nummer === 475 || f.name === "handy", `Backlog ${nummer}`);
      pruefung(m);
    });
  }

  test(`Backlog 476 Kontaktseite im neuen Look dunkel (${f.name})`, async ({ browser }) => {
    const page = await neueSeite(browser, f);
    await page.goto("/kontakt");
    await expect(page.getByRole("heading", { level: 1, name: "Kontakt" })).toBeVisible({ timeout: 60_000 });
    await page.waitForLoadState("networkidle");
    const m = await messeSeite(page);
    test.fail(true, "Backlog 476: /kontakt bleibt hell");
    expect(m.dunkel).toBe(true);
  });
}
