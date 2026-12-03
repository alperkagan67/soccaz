import { expect, test, type Browser, type Page } from "@playwright/test";
import { clickReady, waitHydrated } from "./flows";
import { newUserLook } from "./helpers-look";
import { closeContexts, closeTestDb, createTeam, futureLocal, run } from "./helpers";
import { setPlatformSetting } from "./helpers-db";
import { aktionsZaehler, L11_FENSTER, messeSeite, MITTELKNOPF, pruefeSeite, sammleFehler } from "./l11-pruefpunkte";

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

for (const f of L11_FENSTER) {
  test(`B2 offenes Spiel von der Liste annehmen (${f.name})`, async ({ browser }) => {
    const gastgeber = `L11 Alpha ${f.name} ${run}`;
    const a = await captain(browser, f, `l11va${f.name}`, gastgeber);
    await a.goto("/app/suche/neu");
    await a.getByLabel("Team", { exact: true }).selectOption({ label: gastgeber });
    await a.getByLabel(/Anstoß/).fill(futureLocal(10));
    await clickReady(a.getByRole("button", { name: "Spielsuche erstellen" }));
    await expect(a).toHaveURL(/\/suche\/[0-9a-f-]{36}$/, { timeout: 60_000 });

    const b = await neueSeite(browser, f);
    const fehler = sammleFehler(b); // vor dem ersten Aufruf
    await newUserLook(b, `l11vb${f.name}`);
    await createTeam(b, `L11 Beta ${f.name} ${run}`);
    await b.goto("/suche");
    await pruefeSeite(b, `Offene Spiele ${f.name}`, { ohneHauptaktion: "Liste, die Aktion steht je Zeile" });
    const b2 = aktionsZaehler("B2", 5);
    await b2.tu("Spiel öffnen", () => clickReady(b.locator('[data-kind="search"]').filter({ hasText: gastgeber }).locator('a[href^="/suche/"]').first()));
    await expect(b).toHaveURL(/\/suche\/[0-9a-f-]{36}$/, { timeout: 60_000 });
    const name = /^Spieler .*: \d+x21$/;
    await pruefeSeite(b, `Offenes Spiel ${f.name}`, { gefuellt: true, zuKlein: [name] });
    // Bekannte Funde, festgehalten: schlägt eine dieser Zeilen fehl, ist der Fund behoben und die Ausnahme oben muss weg.
    const offen = await messeSeite(b);
    expect.soft(offen.gefuellt.filter((x) => x !== MITTELKNOPF), "Backlog 480: „Spiel annehmen“ ist nicht gefüllt").toEqual([]);
    expect.soft(offen.zuKlein.some((x) => name.test(x)), "Backlog 481: Namenslink 21 px hoch").toBe(true);
    const annehmen = b.getByRole("button", { name: "Spiel annehmen" });
    await waitHydrated(annehmen, 60_000);
    await b2.tu("Spiel annehmen", () => clickReady(annehmen));
    await expect(b).toHaveURL(/\/lobby\//, { timeout: 60_000 });
    b2.pruefe();
    await expect(b.getByRole("heading", { name: "Dein Stand" })).toBeVisible({ timeout: 60_000 }); // sonst wird eine halb geladene Lobby gemessen
    await pruefeSeite(b, `Lobby ${f.name}`, { kleintexte: ["Ort / Halle: 13.6px"] });
    expect.soft((await messeSeite(b)).kleintexte, "Backlog 482: „Ort / Halle“ mit 13,6 px").toContain("Ort / Halle: 13.6px");
    expect(fehler.liste()).toEqual([]);
  });
}
