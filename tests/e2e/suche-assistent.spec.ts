import { expect, test, type Page } from "@playwright/test";
import { clickReady } from "./flows";
import { closeContexts, createTeam, futureLocal, newUser, run } from "./helpers";
import { setPlatformSetting } from "./helpers-db";

// „Spiel suchen“ als Assistent (docs/ux/umbau-suche-assistent.md, Schalter suche_assistent_enabled): Erstnutzer-Kriterium B1 (Captain mit einem Team, höchstens 10 Aktionen
// vom Start des Assistenten bis zur Bestätigung), beide Wege (fester Termin, flexibel), Fehler am Schritt, Teamschritt nur bei mehreren Teams, Schalter AUS = altes Formular.
test.setTimeout(240_000);
test.describe.configure({ mode: "serial" });
test.beforeAll(async () => {
  await setPlatformSetting("suche_assistent_enabled", true);
});
test.afterAll(async () => {
  await setPlatformSetting("suche_assistent_enabled", false);
});
test.afterEach(async ({ browser }) => {
  await closeContexts(browser);
});

const weiter = (page: Page) => clickReady(page.getByTestId("assistent-weiter"));

async function captain(browser: import("@playwright/test").Browser, key: string, teams = 1) {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await newUser(page, key);
  for (let i = 1; i <= teams; i++) await createTeam(page, `Suche ${key} ${i} ${run}`.slice(0, 40));
  await page.goto("/app/suche/neu");
  await expect(page.getByTestId("assistent")).toBeVisible({ timeout: 60_000 });
  return page;
}

test("B1 fester Termin: Captain mit einem Team kommt mit höchstens 10 Aktionen ans Ziel, der Teamschritt entfällt", async ({ browser }) => {
  const page = await captain(browser, "saf");
  await expect(page.getByTestId("assistent-punkt-team")).toHaveCount(0); // ein Team: keine Frage danach
  let aktionen = 0;
  await page.getByTestId("auswahl-art").getByText("Fester Termin").click(); aktionen++;
  await weiter(page); aktionen++;
  await page.getByLabel("Anstoß (deutsche Zeit)").fill(futureLocal(5, "19:00")); aktionen++;
  await weiter(page); aktionen++;
  await weiter(page); aktionen++; // Wo und gegen wen: alles vorbelegt (Stadt und Stärke des Teams)
  await weiter(page); aktionen++; // Wer darf es sehen: Standard öffentlich
  await expect(page.getByTestId("suche-zusammenfassung")).toContainText("Fester Termin");
  await clickReady(page.getByTestId("assistent-abschluss")); aktionen++;
  await expect(page).toHaveURL(/\/suche\/[0-9a-f-]{36}$/, { timeout: 40_000 });
  expect(aktionen).toBeLessThanOrEqual(10);
});

test("flexibel: Zeitfenster, Zusammenfassung mit Ändern, danach die offene Lobby", async ({ browser }) => {
  const page = await captain(browser, "sal");
  await page.getByTestId("auswahl-art").getByText("Flexibel").click();
  await weiter(page);
  await page.getByLabel("Zeitfenster 1: Tag").fill(futureLocal(6).slice(0, 10));
  await page.getByLabel("Von", { exact: true }).fill("18:00");
  await page.getByLabel("Bis", { exact: true }).fill("20:00");
  expect((await page.getByLabel("Dauer").boundingBox())!.height).toBeGreaterThanOrEqual(44); // Tippfläche
  await weiter(page);
  await weiter(page);
  await weiter(page);
  const z = page.getByTestId("suche-zusammenfassung");
  await expect(z).toContainText("Zeitfenster 1");
  await expect(z).toContainText("18:00 bis 20:00");
  await expect(z).not.toContainText(/d{4}-d{2}-d{2}/); // kein ISO-Datum
  await expect(z).toContainText("Sichtbar");
  // Ändern springt zum Schritt zurück
  await clickReady(z.getByRole("button", { name: "Ändern" }).nth(2));
  await expect(page.getByTestId("assistent")).toHaveAttribute("data-schritt", "2");
  await weiter(page);
  await weiter(page);
  await weiter(page);
  await clickReady(page.getByTestId("assistent-abschluss"));
  await expect(page).toHaveURL(/\/lobby\/offen\/[0-9a-f-]{36}$/, { timeout: 40_000 });
  // Backlog 422 Schritt 2 (Erstnutzer B6): „Lobby schließen“ führt bei AN zur Übersicht mit Hinweis, nicht in den Assistenten
  page.on("dialog", (d) => void d.accept());
  await clickReady(page.getByRole("button", { name: "Lobby schließen" }));
  await expect(page).toHaveURL(/\/app\?lobby=geschlossen$/, { timeout: 40_000 });
  await expect(page.getByTestId("lobby-geschlossen")).toBeVisible();
});

test("ohne Eingabe bleibt der Schritt stehen und nennt den Fehler am Feld", async ({ browser }) => {
  const page = await captain(browser, "sae");
  await weiter(page); // ohne Wahl
  await expect(page.getByRole("alert").first()).toContainText("Bitte wähle");
  await expect(page.getByTestId("assistent")).toHaveAttribute("data-schritt", "1");
  await page.getByTestId("auswahl-art").getByText("Fester Termin").click();
  await weiter(page);
  await weiter(page); // ohne Anstoß
  await expect(page.getByRole("alert").first()).toContainText("Anstoß");
  await expect(page.getByTestId("assistent")).toHaveAttribute("data-schritt", "2");
});

test("mit zwei Captain-Teams steht der Teamschritt vorn", async ({ browser }) => {
  const page = await captain(browser, "sat", 2);
  await expect(page.getByTestId("assistent-punkt-team")).toBeVisible();
  await expect(page.getByLabel("Dein Team (du bist Captain)")).toBeVisible();
});

test("Schalter AUS: das bisherige Formular erscheint, kein Assistent", async ({ browser }) => {
  await setPlatformSetting("suche_assistent_enabled", false);
  try {
    const page = await (await browser.newContext()).newPage();
    await newUser(page, "saa");
    await createTeam(page, `Suche saa ${run}`.slice(0, 40));
    await page.goto("/app/suche/neu");
    await expect(page.getByRole("heading", { name: "Spiel mit festem Termin suchen" })).toBeVisible();
    await expect(page.getByTestId("assistent")).toHaveCount(0);
  } finally {
    await setPlatformSetting("suche_assistent_enabled", true);
  }
});

test("Einstieg (Backlog 422, Schritt 1): Schalter AN führt 'Spiel suchen' in den Assistenten, AUS bleibt 'Spiel anbieten' auf /matchmaking", async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await newUser(page, "sae2");
  await createTeam(page, `Suche sae2 ${run}`.slice(0, 40));
  await page.goto("/app");
  const karte = page.getByTestId("mode-team");
  await expect(karte.getByRole("link", { name: "Spiel suchen" })).toHaveAttribute("href", "/app/suche/neu");
  await page.goto("/suche");
  await expect(page.getByTestId("search-mode-team").getByRole("link", { name: "Spiel suchen" })).toHaveAttribute("href", "/app/suche/neu");
  await clickReady(page.getByTestId("search-mode-team").getByRole("link", { name: "Spiel suchen" }));
  await expect(page.getByTestId("assistent")).toBeVisible({ timeout: 60_000 });
  // Gast: dieselbe Karte führt über die Anmeldung
  const gast = await (await browser.newContext()).newPage();
  await gast.goto("/suche");
  await expect(gast.getByTestId("search-mode-team").getByRole("link", { name: "Spiel suchen" })).toHaveAttribute("href", /\/anmelden\?next=%2Fapp%2Fsuche%2Fneu$/);
  await setPlatformSetting("suche_assistent_enabled", false);
  try {
    await page.goto("/suche");
    await expect(page.getByTestId("search-mode-team").getByRole("link", { name: "Spiel anbieten" })).toHaveAttribute("href", "/matchmaking");
  } finally {
    await setPlatformSetting("suche_assistent_enabled", true);
  }
});

test("422 Schritt 2: /matchmaking führt bei Schalter AN in den Assistenten bzw. mit Filter auf die Liste; AUS zeigt die Seite wie bisher", async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await newUser(page, "sas2");
  await createTeam(page, `Suche sas2 ${run}`.slice(0, 40));
  await page.goto("/matchmaking");
  await expect(page).toHaveURL(/\/app\/suche\/neu$/, { timeout: 60_000 });
  await expect(page.getByTestId("assistent")).toBeVisible();
  await page.goto("/matchmaking?city=Essen&dauer=90");
  await expect(page).toHaveURL(/\/suche\?city=Essen&durationMin=90&art=suche$/, { timeout: 60_000 });
  await expect(page.locator("#offen")).toBeVisible();
  await setPlatformSetting("suche_assistent_enabled", false);
  try {
    await page.goto("/matchmaking");
    await expect(page).toHaveURL(/\/matchmaking$/);
    await expect(page.getByRole("heading", { name: "Spiel anbieten", level: 1 })).toBeVisible();
  } finally {
    await setPlatformSetting("suche_assistent_enabled", true);
  }
});

test("Einstieg Teil B (Look AN): Startseite, Spielarten-Karte und Fußzeile sagen 'Spiel suchen' und führen in den Assistenten (Erstnutzer B4: höchstens 3 Aktionen)", async ({ browser }) => {
  // Konto und Team zuerst (das Willkommen-Hilfsmittel kennt nur den bisherigen Ablauf), dann der Look
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await newUser(page, "sab");
  await createTeam(page, `Suche sab ${run}`.slice(0, 40));
  await setPlatformSetting("look_start_enabled", true);
  try {
    // Gast: die Karte führt über die Anmeldung mit Rückkehr in den Assistenten
    const gast = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
    await gast.goto("/");
    await expect(gast.getByTestId("mode-team").getByRole("link", { name: "Spiel suchen" })).toHaveAttribute("href", /\/anmelden\?next=%2Fapp%2Fsuche%2Fneu$/, { timeout: 60_000 });
    await expect(gast.getByTestId("look-fuss").getByRole("link", { name: "Spiel suchen" })).toHaveAttribute("href", /\/anmelden\?next=%2Fapp%2Fsuche%2Fneu$/);
    // angemeldet mit Team: von / in 2 Aktionen (Karte antippen, Assistent steht)
    await page.goto("/");
    await expect(page.getByTestId("mode-team").getByRole("link", { name: "Spiel suchen" })).toHaveAttribute("href", "/app/suche/neu", { timeout: 60_000 });
    await clickReady(page.getByTestId("mode-team").getByRole("link", { name: "Spiel suchen" }));
    await expect(page.getByTestId("assistent")).toBeVisible({ timeout: 60_000 });
    // Handy, untere Leiste: der Mittelknopf „Spiel suchen“ führt bei AN in den Assistenten (nicht in die Liste)
    await page.goto("/");
    await expect(page.locator("nav.fixed").getByRole("link", { name: "Spiel suchen" })).toHaveAttribute("href", "/app/suche/neu");
    // AUS bleibt der alte Text
    await setPlatformSetting("suche_assistent_enabled", false);
    await page.goto("/");
    await expect(page.getByTestId("mode-team").getByRole("link", { name: "Spiel anbieten" })).toHaveAttribute("href", "/matchmaking");
    await expect(page.locator("nav.fixed").getByRole("link", { name: "Spiel suchen" })).toHaveAttribute("href", "/suche");
  } finally {
    await setPlatformSetting("suche_assistent_enabled", true);
    await setPlatformSetting("look_start_enabled", false);
  }
});
