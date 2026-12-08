import { expect, test, type Browser, type Page } from "@playwright/test";
import { clickReady, waitHydrated } from "./flows";
import { newUserLook } from "./helpers-look";
import { closeContexts, closeTestDb, createTeam, futureLocal, run } from "./helpers";
import { setPlatformSetting, profilFuerMitglieder } from "./helpers-db";
import { aktionsZaehler, L11_FENSTER, messeFertig, messeSeite, pruefeSeite, sammleFehler } from "./l11-pruefpunkte";

// L11 Reihe 4 (Captain, voller Betrieb TURNIER_ONLY=0), Look AN: B2 offenes Spiel annehmen. Höchstzahl aus docs/ux/erstnutzer-ziele.md.
// C2 (Termin vorschlagen) und C4 (Beitritt per Link) fehlen hier noch.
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

const neueSeite = async (browser: Browser, f: (typeof L11_FENSTER)[number]) =>
  (await browser.newContext({ viewport: { width: f.width, height: f.height }, colorScheme: "light" })).newPage();

async function captain(browser: Browser, f: (typeof L11_FENSTER)[number], key: string, team: string): Promise<Page> {
  const page = await neueSeite(browser, f);
  await newUserLook(page, key);
  await createTeam(page, team);
  return page;
}

/** Gastgeber (Team A) legt eine Spielsuche an; Rückgabe: Name des Gastgeber-Teams. */
async function ausschreiben(browser: Browser, f: (typeof L11_FENSTER)[number], key: string): Promise<string> {
  const gastgeber = `L11 ${key} ${run}`;
  const a = await captain(browser, f, `l11a${key}`, gastgeber);
  await profilFuerMitglieder(`l11a${key}-${run}@test.local`.toLowerCase()); // ohne Freigabe (0068) gäbe es keinen Namenslink und Backlog 481 sähe nur scheinbar behoben aus
  await a.goto("/app/suche/neu");
  await a.getByLabel("Team", { exact: true }).selectOption({ label: gastgeber });
  await a.getByLabel(/Anstoß/).fill(futureLocal(10));
  await clickReady(a.getByRole("button", { name: "Spielsuche erstellen" }));
  await expect(a).toHaveURL(/\/suche\/[0-9a-f-]{36}$/, { timeout: 60_000 });
  return gastgeber;
}

const zeile = (page: Page, gastgeber: string) => page.locator('[data-kind="search"]').filter({ hasText: gastgeber }).locator('a[href^="/suche/"]').first();
const NAMENSLINK = /^Spieler .*: \d+x21$/;
const ORT_HALLE = "Halle: 13.6px"; // 569: das Feld heißt „Halle“ (Auswahl statt Freitext), gleiche Label-Größe
/** Der Teilen-Link der Lobby-Zeilen in „Offene Spiele“ (steht nur da, wenn es Lobbys gibt). */
const TEILEN = /^Teilen: \d+x44$/;

/** Ein gemeinsamer Aufbau für alle bekannten Funde: offenes Spiel ansehen, annehmen, dann die Liste mit der Lobby. Gemessen wird je Station einmal. */
async function messeFunde(browser: Browser, f: (typeof L11_FENSTER)[number]) {
  const gastgeber = await ausschreiben(browser, f, `Fund${f.name}g`);
  const b = await captain(browser, f, `l11fund${f.name}`, `L11 Fund${f.name}b ${run}`);
  await b.goto("/suche");
  await clickReady(zeile(b, gastgeber));
  await expect(b).toHaveURL(/\/suche\/[0-9a-f-]{36}$/, { timeout: 60_000 });
  const annehmen = b.getByRole("button", { name: "Spiel annehmen" });
  await waitHydrated(annehmen, 60_000);
  await expect.poll(async () => (await messeSeite(b)).dunkel).toBe(true);
  const angebot = await messeFertig(b);
  await clickReady(annehmen);
  await expect(b).toHaveURL(/\/lobby\//, { timeout: 60_000 });
  await expect(b.getByRole("heading", { name: "Dein Stand" })).toBeVisible({ timeout: 60_000 }); // sonst wird eine halb geladene Lobby gemessen
  const lobby = await messeFertig(b);
  await b.goto("/suche");
  await expect(b.getByRole("link", { name: "Teilen", exact: true }).first()).toBeVisible({ timeout: 60_000 });
  const liste = await messeFertig(b);
  return { angebot, lobby, liste };
}

for (const f of L11_FENSTER) {
  test(`B2 offenes Spiel von der Liste annehmen (${f.name})`, async ({ browser }) => {
    const gastgeber = await ausschreiben(browser, f, `Alpha${f.name}`);
    const b = await neueSeite(browser, f);
    const fehler = sammleFehler(b); // vor dem ersten Aufruf
    await newUserLook(b, `l11vb${f.name}`);
    await createTeam(b, `L11 Beta ${f.name} ${run}`);
    await b.goto("/suche");
    await pruefeSeite(b, `Offene Spiele ${f.name}`, { zuKlein: [TEILEN] }); // Backlog 494; Hauptaktion: „Spiel anbieten“
    const b2 = aktionsZaehler("B2", 5);
    await b2.tu("Spiel öffnen", () => clickReady(zeile(b, gastgeber)));
    await expect(b).toHaveURL(/\/suche\/[0-9a-f-]{36}$/, { timeout: 60_000 });
    await pruefeSeite(b, `Offenes Spiel ${f.name}`, { fehlendeHauptaktion: "Backlog 480", zuKlein: [NAMENSLINK] }); // Backlog 481
    const annehmen = b.getByRole("button", { name: "Spiel annehmen" });
    await waitHydrated(annehmen, 60_000);
    await b2.tu("Spiel annehmen", () => clickReady(annehmen));
    await expect(b).toHaveURL(/\/lobby\//, { timeout: 60_000 });
    b2.pruefe();
    await expect(b.getByRole("heading", { name: "Dein Stand" })).toBeVisible({ timeout: 60_000 }); // sonst wird eine halb geladene Lobby gemessen
    await pruefeSeite(b, `Lobby ${f.name}`, { kleintexte: [ORT_HALLE] }); // Backlog 482
    expect(fehler.liste()).toEqual([]);
  });

  // Bekannt rot. Wird ein Fund behoben, meldet Playwright „unerwartet bestanden“: dann das test.fail und die Ausnahme im Hauptablauf entfernen.
  // Der Aufbau läuft einmal je Fenstergröße; jeder Fund bleibt ein eigener Test. Schlägt der Aufbau fehl, sind die Tests rot, nicht „erwartet rot“.
  test.describe(`bekannte Funde (${f.name})`, () => {
    let m: Awaited<ReturnType<typeof messeFunde>>;
    test.beforeAll(async ({ browser }) => {
      test.setTimeout(240_000);
      m = await messeFunde(browser, f);
      await closeContexts(browser);
    });

    test(`Backlog 480 „Spiel annehmen“ ist die gefüllte Hauptaktion (${f.name})`, () => {
      test.fail(true, "Backlog 480");
      expect(m.angebot.haupt).toHaveLength(1);
    });

    test(`Backlog 481 Namenslink im offenen Spiel mindestens 44 px (${f.name})`, () => {
      test.fail(true, "Backlog 481");
      expect(m.angebot.zuKlein.filter((x) => NAMENSLINK.test(x))).toEqual([]);
    });

    test(`Backlog 482 „Halle“ (Spielort) in der Lobby mindestens 14 px (${f.name})`, () => {
      test.fail(true, "Backlog 482");
      expect(m.lobby.kleintexte).not.toContain(ORT_HALLE);
    });

    test(`Backlog 494 Teilen-Link in „Offene Spiele“ mindestens 44 px (${f.name})`, () => {
      test.fail(true, "Backlog 494");
      expect(m.liste.zuKlein.filter((x) => TEILEN.test(x))).toEqual([]);
    });
  });
}
