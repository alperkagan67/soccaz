import { expect, test, type Page } from "@playwright/test";
import { closeContexts, devLogin, newUser, run } from "./helpers";
import { query, userIdByEmail } from "./helpers-db";
import { clickReady, waitHydrated } from "./flows";

// Vertrag 011 v4, AC-18 (Erstnutzer: Mitarbeiter einladen in höchstens 4 Schritten) und AC-17 (persönliche Zugänge): Meine Halle öffnen, "Mitarbeiter" wählen, E-Mail eintragen, "Einladen".
// Die Google-Anmeldung des Eingeladenen ist im Test nicht möglich: der Zugang des Kollegen wird per Datenbank aktiviert (die Einlösung deckt die Integration hallen-zugang-persoenlich ab).
test.setTimeout(180_000);

const halleIds: string[] = [];
test.afterEach(async ({ browser }) => {
  await closeContexts(browser);
  for (const id of halleIds.splice(0)) {
    await query("delete from venue_access where venue_id = $1", [id]);
    await query("delete from venues where id = $1", [id]);
  }
});

const VIEWPORTS = { handy: { width: 390, height: 844 }, desktop: { width: 1440, height: 900 } } as const;

async function ohneUeberlauf(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
}

for (const [name, viewport] of Object.entries(VIEWPORTS)) {
  test(`Mitarbeiter einladen in vier Schritten, Kollege entfernen, letzte Person geschützt (${name})`, async ({ browser }) => {
    const page = await (await browser.newContext({ viewport })).newPage();
    await newUser(page, `mit${name}`);
    const boss = await userIdByEmail(`mit${name}-${run}@test.local`);
    const [v] = await query<{ id: string }>("insert into venues (name, city, is_partner, active) values ($1, 'Essen', true, false) returning id", [`E2E Mitarbeiterhalle ${name} ${run}`]);
    halleIds.push(v.id);
    await query("insert into venue_access (venue_id, user_id, status, assigned_at) values ($1, $2, 'active', now())", [v.id, boss]);
    page.on("dialog", (d) => d.accept());

    // Schritt 1: Meine Halle öffnen; Schritt 2: "Mitarbeiter" wählen
    await page.goto("/halle");
    await clickReady(page.getByTestId("mitarbeiter-link"));
    await expect(page).toHaveURL(/\/halle\/mitarbeiter/);
    await expect(page.getByRole("heading", { name: "Mitarbeiter", level: 1 })).toBeVisible();
    await waitHydrated(page.getByRole("button", { name: "Einladen" }));
    await expect(page.getByTestId("mitarbeiter-aktiv")).toHaveCount(1); // nur man selbst
    await ohneUeberlauf(page);

    // Schritt 3: E-Mail eintragen; Schritt 4: Einladen
    const mail = `kollege-${name}-${run}@test.local`;
    await page.getByLabel("E-Mail-Adresse (Google)").fill(mail);
    await clickReady(page.getByRole("button", { name: "Einladen" }));
    await expect(page.getByTestId("mitarbeiter-eingeladen")).toContainText(mail);
    await expect(page.getByRole("status")).toContainText("Eingeladen");
    await ohneUeberlauf(page);

    // dieselbe Adresse noch einmal: Fehler am Feld, keine Sackgasse
    await page.getByLabel("E-Mail-Adresse (Google)").fill(mail);
    await clickReady(page.getByRole("button", { name: "Einladen" }));
    await expect(page.locator("p.error")).toHaveCount(1); // die Meldung steht genau einmal
    await expect(page.locator("p.error")).toContainText("Diese Adresse kann nicht eingeladen werden");
    await expect(page.getByText("Bitte prüfe die markierten Felder")).toHaveCount(0);

    // Kollege mit eigenem Konto bekommt (per Datenbank, statt Google) einen EIGENEN Zugang und sieht dieselbe Halle
    const kollegePage = await (await browser.newContext({ viewport })).newPage();
    await newUser(kollegePage, `kol${name}`);
    const kollegeId = await userIdByEmail(`kol${name}-${run}@test.local`);
    await query("update venue_access set user_id = $1, status = 'active', assigned_at = now(), invited_email = null where venue_id = $2 and status = 'invited'", [kollegeId, v.id]);
    await kollegePage.goto("/halle/mitarbeiter");
    await expect(kollegePage.getByTestId("mitarbeiter-aktiv")).toHaveCount(2);
    await expect(kollegePage.getByRole("link", { name: "Meine Halle" })).toBeVisible();

    // Den Kollegen entfernen: der Zugang endet sofort, die eigene Person bleibt
    await page.reload();
    await waitHydrated(page.getByRole("button", { name: "Einladen" }));
    await expect(page.getByTestId("mitarbeiter-aktiv")).toHaveCount(2);
    const zeileKollege = page.getByTestId("mitarbeiter-aktiv").filter({ hasNotText: "(du)" });
    await clickReady(zeileKollege.getByRole("button", { name: "Entfernen" }));
    await expect(page.getByTestId("mitarbeiter-aktiv")).toHaveCount(1);
    await kollegePage.goto("/halle");
    await expect(kollegePage.getByRole("heading", { name: "Meine Halle" })).toHaveCount(0); // 404: kein Zugang mehr

    // Die einzige Person kann sich nicht selbst entfernen: kein Knopf, stattdessen Erklärung mit Link zum Kontakt
    await expect(page.getByTestId("mitarbeiter-aktiv").getByRole("button", { name: "Entfernen" })).toHaveCount(0);
    await expect(page.getByTestId("mitarbeiter-letzte")).toContainText("einzige Person");
    await expect(page.getByTestId("mitarbeiter-letzte").getByRole("link", { name: "Kontakt" })).toHaveAttribute("href", "/kontakt");
    await ohneUeberlauf(page);
  });
}

test("fremde Konten ohne Zugang bekommen die Seite nicht (404)", async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: VIEWPORTS.handy })).newPage();
  await devLogin(page, `mit-fremd-${run}@test.local`, "Fremd Mitarbeiter", "/halle/mitarbeiter");
  await expect(page.getByRole("heading", { name: "Mitarbeiter", level: 1 })).toHaveCount(0);
});
