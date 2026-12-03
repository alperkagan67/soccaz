import { expect, test, type Browser } from "@playwright/test";
import { clickReady, waitHydrated } from "./flows";
import { newUserLook } from "./helpers-look";
import { closeContexts, closeTestDb, run } from "./helpers";
import { setPlatformSetting } from "./helpers-db";
import { aktionsZaehler, L11_FENSTER, pruefeSeite, sammleFehler, sammlerGegenprobe } from "./l11-pruefpunkte";

// L11 Reihe 1 (Gast und neuer Spieler), Look AN: A1 Anmelden, E2 Mitteilung abstellen, E4 Position ändern. Höchstzahlen aus docs/ux/erstnutzer-ziele.md.
test.describe.configure({ mode: "serial" });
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
  test(`A1 Anmelden (${f.name})`, async ({ browser }) => {
    const page = await neueSeite(browser, f);
    const fehler = sammleFehler(page);
    await page.goto("/anmelden");
    await pruefeSeite(page, `Anmelden ${f.name}`);
    await sammlerGegenprobe(page);
    const a1 = aktionsZaehler("A1", 4);
    await waitHydrated(page.getByRole("button", { name: "Als Dev-Nutzer anmelden" }));
    await a1.tu("E-Mail", () => page.getByLabel("E-Mail").fill(`l11a1${f.name}-${run}@test.local`));
    await a1.tu("Name", () => page.getByLabel("Name").fill("Spieler l11a1"));
    await a1.tu("Anmelden", () => clickReady(page.getByRole("button", { name: "Als Dev-Nutzer anmelden" })));
    await expect(page).toHaveURL(/\/willkommen/);
    a1.pruefe();
    expect(fehler.liste().filter((x) => !x.includes("l11-gegenprobe"))).toEqual([]);
  });

  test(`E2 Mitteilung abstellen und E4 Position ändern (${f.name})`, async ({ browser }) => {
    const page = await neueSeite(browser, f);
    await newUserLook(page, `l11e${f.name}`);
    const fehler = sammleFehler(page);
    await pruefeSeite(page, `Meine Spiele ${f.name}`);

    const e2 = aktionsZaehler("E2", 4);
    await e2.tu("Einstellungen", () => clickReady(page.getByRole("main").getByRole("link", { name: "Einstellungen", exact: true }).first()));
    await expect(page).toHaveURL(/\/app\/einstellungen$/);
    await pruefeSeite(page, `Einstellungen ${f.name}`);
    await e2.tu("Benachrichtigungen", () => clickReady(page.getByRole("main").getByRole("link", { name: /^Benachrichtigungen/ })));
    await expect(page).toHaveURL(/\/benachrichtigungen$/);
    await pruefeSeite(page, `Benachrichtigungen ${f.name}`);
    const speichern = page.getByRole("button", { name: "Benachrichtigungen speichern", exact: true });
    await waitHydrated(speichern);
    await e2.tu("Häkchen weg", () => page.getByLabel("Neues Mitglied in deinem Team").uncheck());
    await e2.tu("Speichern", () => clickReady(speichern));
    await expect(page.getByText("Gespeichert.").first()).toBeVisible();
    e2.pruefe();

    await page.goto("/app");
    const e4 = aktionsZaehler("E4", 3);
    await e4.tu("Einstellungen", () => clickReady(page.getByRole("main").getByRole("link", { name: "Einstellungen", exact: true }).first()));
    await e4.tu("Profil", () => clickReady(page.getByRole("main").getByRole("link", { name: /^Profil/ }).first()));
    await expect(page).toHaveURL(/\/app\/einstellungen\/profil$/);
    await pruefeSeite(page, `Profil ${f.name}`);
    const profil = page.getByRole("button", { name: "Profil speichern" });
    await waitHydrated(profil);
    await e4.tu("Position wählen", () => page.getByLabel("Position").selectOption({ index: 0 }));
    await e4.tu("Speichern", () => clickReady(profil));
    await expect(page.getByText("Gespeichert.").first()).toBeVisible();
    // Nach Lesart des Codes sind es 4 Aktionen (Einstellungen, Profil, Position, Speichern) bei Höchstzahl 3: erst im Lauf bestätigen und dem Task Manager melden, die Zahl nicht anheben.
    e4.pruefe();
    expect(fehler.liste()).toEqual([]);
  });
}
