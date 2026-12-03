import { expect, test } from "@playwright/test";
import { clickReady, waitHydrated } from "./flows";
import { closeContexts, closeTestDb, newUser } from "./helpers";

// T7: Einstellungen in Unterseiten. Erstnutzer-Wege ab /app: Mitteilung abschalten (E2) und Konto löschen finden (E3); jede Unterseite führt zurück zur Übersicht.
test.setTimeout(180_000);
test.afterEach(async ({ browser }) => {
  await closeContexts(browser);
});
test.afterAll(async () => {
  await closeTestDb();
});

for (const breite of [390, 1440]) {
  test(`Übersicht, Wege und Rücklink (${breite} px)`, async ({ browser }) => {
    const page = await (await browser.newContext({ viewport: { width: breite, height: breite === 390 ? 844 : 900 } })).newPage();
    await newUser(page, `eu${breite}`);

    // E2: Kachel "Einstellungen" (1), Benachrichtigungen (2), Häkchen (3), Speichern (4)
    await clickReady(page.getByRole("link", { name: "Einstellungen", exact: true }).first());
    await expect(page).toHaveURL(/\/app\/einstellungen$/);
    await clickReady(page.getByRole("main").getByRole("link", { name: /^Benachrichtigungen/ })); // die Glocke in der Kopfzeile heißt ebenso
    await expect(page).toHaveURL(/\/app\/einstellungen\/benachrichtigungen$/);
    const haken = page.getByLabel("Neues Mitglied in deinem Team");
    await waitHydrated(page.getByRole("button", { name: "Speichern", exact: true }));
    await haken.uncheck();
    await clickReady(page.getByRole("button", { name: "Speichern", exact: true }));
    await expect(page.getByText("Gespeichert.").first()).toBeVisible();
    await page.reload();
    await expect(page.getByLabel("Neues Mitglied in deinem Team")).not.toBeChecked();

    // Rücklink zur Übersicht, E3: Konto löschen ist ein eigener Bereich, nichts ist vorausgefüllt
    await clickReady(page.getByTestId("einstellungen-zurueck"));
    await expect(page).toHaveURL(/\/app\/einstellungen$/);
    await clickReady(page.getByRole("main").getByRole("link", { name: /^Konto löschen/ }));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Konto löschen");
    await expect(page.getByLabel(/Tippe LÖSCHEN/)).toHaveValue("");

    for (const [pfad, titel] of [["/app/einstellungen/profil", "Profil"], ["/app/einstellungen/daten", "Meine Daten"]] as const) {
      await page.goto(pfad);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(titel);
      await expect(page.getByTestId("einstellungen-zurueck")).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    }
  });
}
