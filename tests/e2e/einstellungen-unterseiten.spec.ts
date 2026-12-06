import { expect, test } from "@playwright/test";
import { clickReady, waitHydrated } from "./flows";
import { addTeamMember, closeContexts, closeTestDb, createTeam, newUser, run, seedUser, teamIdByName } from "./helpers";
import { setPlatformSetting } from "./helpers-db";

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
    const haken = page.getByLabel("Neuer Spieler in deinem Team");
    await waitHydrated(page.getByRole("button", { name: "Benachrichtigungen speichern", exact: true }));
    await haken.uncheck();
    await clickReady(page.getByRole("button", { name: "Benachrichtigungen speichern", exact: true }));
    await expect(page.getByText("Gespeichert.").first()).toBeVisible();
    await page.reload();
    await expect(page.getByLabel("Neuer Spieler in deinem Team")).not.toBeChecked();

    // Rücklink zur Übersicht, E3: Konto löschen ist ein eigener Bereich, nichts ist vorausgefüllt
    await clickReady(page.getByTestId("einstellungen-zurueck"));
    await expect(page).toHaveURL(/\/app\/einstellungen$/);
    await clickReady(page.getByRole("main").getByRole("link", { name: /^Konto löschen/ }));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Konto löschen");
    await expect(page.getByLabel(/Tippe LÖSCHEN/)).toHaveValue("");
    await expect(page.getByTestId("folgen-nicht-verfuegbar")).toHaveCount(0);
    await expect(page.getByTestId("folgen-hindernisse")).toHaveCount(0); // neues Konto: nichts im Weg

    for (const [pfad, titel] of [["/app/einstellungen/profil", "Profil"], ["/app/einstellungen/daten", "Meine Daten"]] as const) {
      await page.goto(pfad);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(titel);
      await expect(page.getByTestId("einstellungen-zurueck")).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    }
  });
}

// Backlog 620: vom Posteingang führt ein klar benannter Link zu den Einstellungen der Benachrichtigungen, in beiden Looks.
test("Posteingang: „Benachrichtigungen einstellen“ steht unter der Überschrift und ist gut zu treffen (beide Looks)", async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await newUser(page, "eu620");
  try {
    for (const look of [false, true]) {
      await setPlatformSetting("look_start_enabled", look);
      for (const breite of [390, 1440]) {
        await page.setViewportSize({ width: breite, height: 844 });
        await page.goto("/app/benachrichtigungen");
        const link = page.getByRole("main").getByRole("link", { name: "Benachrichtigungen einstellen" });
        await expect(link).toBeVisible();
        const titel = page.getByRole("main").getByRole("heading", { level: 1 });
        const [l, t] = [(await link.boundingBox())!, (await titel.boundingBox())!];
        expect(l.height, `Look ${look} ${breite}: Höhe`).toBeGreaterThanOrEqual(44);
        expect(l.y, `Look ${look} ${breite}: unter der Überschrift`).toBeGreaterThanOrEqual(t.y + t.height - 1);
        expect(await link.evaluate((x) => getComputedStyle(x).textDecorationLine)).toBe("underline");
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      }
    }
  } finally {
    await setPlatformSetting("look_start_enabled", false);
  }
  await clickReady(page.getByRole("main").getByRole("link", { name: "Benachrichtigungen einstellen" }));
  await expect(page).toHaveURL(/\/app\/einstellungen\/benachrichtigungen$/);
});

// T7 B: Folgen vor dem Löschen. Einziges Mitglied: das Team wird aufgelöst. Einziger Admin mit Mitgliedern: Hindernis mit Weg zum Team; das Formular bleibt und die Löschung weist selbst ab.
for (const breite of [390, 1440]) {
  test(`Konto löschen nennt die Folgen für Teams (${breite} px)`, async ({ browser }) => {
    const page = await (await browser.newContext({ viewport: { width: breite, height: breite === 390 ? 844 : 900 } })).newPage();
    await newUser(page, `kl${breite}`);
    const name = `Folgen ${breite} ${run}`;
    await createTeam(page, name);

    await page.goto("/app/einstellungen/konto-loeschen");
    await expect(page.getByTestId("folgen-teams")).toContainText("wird aufgelöst, weil du der einzige Spieler bist");
    await expect(page.getByTestId("folgen-hindernisse")).toHaveCount(0);

    await addTeamMember(await teamIdByName(name), await seedUser(`klm${breite}`));
    await page.reload();
    const weg = page.getByTestId("folgen-hindernisse");
    await expect(weg).toContainText("Bitte mache zuerst jemanden zum Admin.");
    await expect(weg.getByRole("link", { name: "Zum Team" })).toHaveAttribute("href", /^\/teams\//);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await page.getByLabel(/Tippe LÖSCHEN/).fill("LÖSCHEN");
    await clickReady(page.getByRole("button", { name: "Konto endgültig löschen" }));
    await expect(page.getByText("Bitte mache zuerst jemanden zum Admin.")).toHaveCount(2); // Vorschau und Abweisung der Löschung
    await clickReady(weg.getByRole("link", { name: "Zum Team" }));
    await expect(page).toHaveURL(/\/teams\//);
  });
}
