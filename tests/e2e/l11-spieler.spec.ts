import { expect, test, type Browser } from "@playwright/test";
import { clickReady, waitHydrated } from "./flows";
import { newUserLook } from "./helpers-look";
import { closeContexts, closeTestDb, run } from "./helpers";
import { setPlatformSetting } from "./helpers-db";
import { aktionsZaehler, FARBFELDER, KOPF_LINKS, L11_FENSTER, messeSeite, pruefeSeite, sammleFehler, sammlerGegenprobe } from "./l11-pruefpunkte";

// L11 Reihe 1 (Gast und neuer Spieler), Look AN: A1 Anmelden, E2 Mitteilung abstellen, E4 Position ändern. Höchstzahlen aus docs/ux/erstnutzer-ziele.md.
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

// Bekannt rot (Backlog 473): drei Zusatzzeilen der Spielarten auf „Meine Spiele“ haben 13 px.
const KLEIN_MEINE_SPIELE = ["2 Teams: 13px", "Freunde: 13px", "4 bis 16 Teams: 13px"];

type Messung = Awaited<ReturnType<typeof messeSeite>>;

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

  test(`E2 Mitteilung abstellen, dazu die Seitenprüfung Profil (${f.name})`, async ({ browser }) => {
    const page = await neueSeite(browser, f);
    const fehler = sammleFehler(page); // vor dem ersten Aufruf: Anmeldung und Willkommen zählen mit
    await newUserLook(page, `l11e${f.name}`);
    await pruefeSeite(page, `Meine Spiele ${f.name}`, { kleintexte: KLEIN_MEINE_SPIELE });

    const e2 = aktionsZaehler("E2", 4);
    await e2.tu("Einstellungen", () => clickReady(page.getByRole("main").getByRole("link", { name: "Einstellungen", exact: true }).first()));
    await expect(page).toHaveURL(/\/app\/einstellungen$/);
    await pruefeSeite(page, `Einstellungen ${f.name}`, { ohneHauptaktion: "Auswahlliste" });
    await e2.tu("Benachrichtigungen", () => clickReady(page.getByRole("main").getByRole("link", { name: /^Benachrichtigungen/ })));
    await expect(page).toHaveURL(/\/benachrichtigungen$/);
    await pruefeSeite(page, `Benachrichtigungen ${f.name}`, { gefuellt: true }); // Backlog 479
    const speichern = page.getByRole("button", { name: "Benachrichtigungen speichern", exact: true });
    await waitHydrated(speichern);
    await e2.tu("Häkchen weg", () => page.getByLabel("Neues Mitglied in deinem Team").uncheck());
    await e2.tu("Speichern", () => clickReady(speichern));
    await expect(page.getByText("Gespeichert.").first()).toBeVisible();
    e2.pruefe();

    await page.goto("/app/einstellungen/profil");
    await pruefeSeite(page, `Profil ${f.name}`, { zuKlein: [FARBFELDER] });
    expect(fehler.liste()).toEqual([]);
  });

  // Bekannt rot (Backlog 472): E4 erlaubt 3 Aktionen. Hier steht der SOLL-Weg (von /app direkt zum Profil, Position wählen, Speichern); heute fehlt der direkte Link,
  // es sind 4 Aktionen (Einstellungen, Profil, Position, Speichern). Sobald der Link da ist, meldet Playwright „unerwartet bestanden“: dann test.fail entfernen.
  test(`E4 Position ändern in höchstens 3 Aktionen (${f.name})`, async ({ browser }) => {
    const page = await neueSeite(browser, f);
    await newUserLook(page, `l11v${f.name}`);
    await expect(page.getByRole("main").getByRole("link", { name: "Einstellungen", exact: true }).first()).toBeVisible({ timeout: 60_000 });
    test.fail(true, "Backlog 472: kein Weg in 3 Aktionen");
    const direkt = page.locator('a[href="/app/einstellungen/profil"]').filter({ visible: true }).first();
    await expect(direkt).toBeVisible({ timeout: 5_000 });
    const e4 = aktionsZaehler("E4", 3);
    await e4.tu("Profil", () => clickReady(direkt));
    const speichern = page.getByRole("button", { name: "Profil speichern" });
    await waitHydrated(speichern);
    await e4.tu("Position wählen", () => page.getByLabel("Position").selectOption({ index: 0 }));
    await e4.tu("Speichern", () => clickReady(speichern));
    await expect(page.getByText("Gespeichert.").first()).toBeVisible();
    e4.pruefe();
  });

  test(`Meine Spiele: Spielarten mindestens 14 px (${f.name})`, async ({ browser }) => {
    const page = await neueSeite(browser, f);
    await newUserLook(page, `l11k${f.name}`);
    await expect(page.getByText("4 bis 16 Teams").first()).toBeVisible({ timeout: 60_000 });
    const { kleintexte } = await messeSeite(page);
    test.fail(true, "Backlog 473: drei Spielarten-Zeilen mit 13 px");
    expect(kleintexte.filter((k) => KLEIN_MEINE_SPIELE.includes(k))).toEqual([]);
  });

  // Bekannt rot. Wird ein Fund behoben, meldet Playwright „unerwartet bestanden“: dann test.fail und die Ausnahme entfernen.
  for (const [nummer, was, pfad, nurAuf, pruefung] of [
    [477, "Kopf-Links mindestens 44 px", "/app", "desktop", (m: Messung) => expect(m.zuKlein.filter((x) => KOPF_LINKS.test(x))).toEqual([])],
    [478, "Farbfelder im Profil mindestens 44 px", "/app/einstellungen/profil", "beide", (m: Messung) => expect(m.zuKlein.filter((x) => FARBFELDER.test(x))).toEqual([])],
    [479, "Benachrichtigungen mit gefüllter Hauptaktion", "/app/einstellungen/benachrichtigungen", "beide", (m: Messung) => expect(m.gefuellt.filter((x) => x !== "Spiel suchen")).toHaveLength(1)],
  ] as const) {
    test(`Backlog ${nummer} ${was} (${f.name})`, async ({ browser }) => {
      const page = await neueSeite(browser, f);
      await newUserLook(page, `l11n${nummer}${f.name}`);
      await page.goto(pfad);
      await expect(page.locator("main").first()).toBeVisible({ timeout: 60_000 });
      await expect.poll(async () => (await messeSeite(page)).dunkel).toBe(true);
      await page.waitForLoadState("networkidle");
      const m = await messeSeite(page);
      // 477 gibt es nur am Desktop (am Handy keine Kopf-Links): dort muss die Prüfung bestehen.
      test.fail(nurAuf === "beide" || nurAuf === f.name, `Backlog ${nummer}`);
      pruefung(m);
    });
  }
}
