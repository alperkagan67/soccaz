import { expect, test, type Page } from "@playwright/test";
import { closeContexts, closeTestDb } from "./helpers";
import { setPlatformSetting } from "./helpers-db";
import { newUserLook } from "./helpers-look";
import { messeSeite } from "./l11-pruefpunkte";

// Backlog 601: Livescore und Rangliste im Leerzustand mit genau einem Weg weiter zu den offenen Spielen; als Gast und angemeldet, beide Looks.
// Im neuen Look ist der Weg die einzige gefüllte Fläche der GANZEN Seite (Kopf, Inhalt, untere Leiste). Im alten Look nur der Inhalt:
// dort sind „Anmelden“ im Kopf und die Mitte der unteren Leiste schon immer zusätzlich gefüllt (vorbestehend).
test.afterAll(async () => {
  await setPlatformSetting("look_start_enabled", false);
  await closeTestDb();
});
test.afterEach(async ({ browser }) => {
  await closeContexts(browser);
});

const fenster = [
  { name: "390", viewport: { width: 390, height: 844 } },
  { name: "1280", viewport: { width: 1280, height: 800 } },
];

/** Der eine Link: sichtbar, Tippfläche mindestens 44 px, Schrift mindestens 14 px, die einzige gefüllte Fläche, führt auf die offenen Spiele. */
async function pruefeWeg(page: Page, look: boolean) {
  const link = page.locator("main").getByRole("link", { name: "Offene Spiele ansehen" });
  await expect(link).toHaveCount(1);
  await expect(link).toBeVisible();
  const mass = await link.evaluate((el) => ({ hoehe: el.getBoundingClientRect().height, schrift: parseFloat(getComputedStyle(el).fontSize) }));
  expect(mass.hoehe).toBeGreaterThanOrEqual(44);
  expect(mass.schrift).toBeGreaterThanOrEqual(14);
  await expect(page.locator("main .btn-primary")).toHaveCount(1);
  await expect(page.locator("[data-look]")).toHaveCount(look ? 1 : 0);
  if (look) await expect.poll(async () => (await messeSeite(page)).gefuellt).toEqual(["Offene Spiele ansehen"]);
  await link.click();
  await expect(page).toHaveURL(/\/suche$/, { timeout: 60_000 });
}

const seiten = [
  {
    name: "Rangliste ohne Wertung",
    pfad: "/rangliste?monat=2000-01", // ein Monat ohne Spiele
    leer: "In diesem Monat wurden noch keine Spiele gewertet.",
  },
  { name: "Livescore ohne laufendes Spiel", pfad: "/spiele", leer: "Gerade läuft kein Spiel." },
];

for (const look of [false, true]) {
  for (const angemeldet of [false, true]) {
    test(`Leerzustand (Look ${look ? "AN" : "AUS"}, ${angemeldet ? "angemeldet" : "Gast"}): ein Weg weiter`, async ({ browser }) => {
      test.setTimeout(240_000);
      await setPlatformSetting("look_start_enabled", look);
      for (const f of fenster) {
        const page = await (await browser.newContext({ viewport: f.viewport })).newPage();
        if (angemeldet) await newUserLook(page, `leer${look ? "n" : "a"}${f.name}`);
        for (const s of seiten) {
          await page.goto(s.pfad);
          await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 60_000 });
          // Läuft aus einem anderen Test gerade ein Spiel, gibt es beim Livescore keinen Leerzustand (die Darstellung deckt tests/unit/leerzustand-weiter.test.ts ab)
          if (s.pfad === "/spiele" && !(await page.getByText(s.leer).isVisible())) {
            test.info().annotations.push({ type: "hinweis", description: "Livescore übersprungen: in der Testdatenbank läuft gerade ein Spiel" });
            continue;
          }
          await expect(page.getByText(s.leer), `${s.name} ${f.name}`).toBeVisible({ timeout: 60_000 });
          await pruefeWeg(page, look);
        }
      }
    });
  }
}

// Nach dem Seitenwechsel im Browser bleibt die alte Seite versteckt im Dokument (Activity): ihre Regel darf „Anmelden“ im Kopf dann nicht mehr zum Umriss machen.
for (const von of [
  { name: "leerem Livescore", pfad: "/spiele", bereit: "Gerade läuft kein Spiel." },
  { name: "leerer Rangliste", pfad: "/rangliste?monat=2000-01", bereit: "In diesem Monat wurden noch keine Spiele gewertet." },
  { name: "der Spielsuche", pfad: "/suche", bereit: null },
]) {
  test(`Seitenwechsel von ${von.name}: „Anmelden“ im Kopf ist danach wieder gefüllt`, async ({ browser }) => {
    await setPlatformSetting("look_start_enabled", true);
    const page = await (await browser.newContext({ viewport: fenster[0].viewport })).newPage();
    await page.goto(von.pfad);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 60_000 });
    if (von.bereit) {
      test.skip(!(await page.getByText(von.bereit).isVisible()), "in der Testdatenbank gibt es gerade keinen Leerzustand");
    }
    await expect.poll(async () => (await messeSeite(page)).gefuellt).not.toContain("Anmelden");
    await page.locator("nav.fixed").getByRole("link", { name: "Turniere" }).click(); // Wechsel im Browser, kein Neuladen
    await expect(page).toHaveURL(/\/turniere$/, { timeout: 60_000 });
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 60_000 });
    await expect.poll(async () => (await messeSeite(page)).gefuellt).toContain("Anmelden");
  });
}
