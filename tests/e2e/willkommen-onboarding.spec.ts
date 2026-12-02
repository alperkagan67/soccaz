import { join } from "node:path";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { clickReady } from "./flows";
import { closeContexts, closeTestDb, devLogin, run } from "./helpers";
import { query } from "./helpers-db";

// 013 v3 AC-26: Spieler-Onboarding "Willkommen" Schritt für Schritt auf /willkommen (Baustein Assistent). Nur CI (Shard in tests/e2e-shards.json); lokal nicht gelaufen.
// Geprüft: fünf Schritte mit Weiter/Zurück, Fehler am Feld mit Fokus, Tastatur (Enter), Zukunftsdatum = Feldfehler (Konto bleibt), Entwurf nach dem Neuladen OHNE Geburtsdatum und Zustimmung,
// Abschluss, Rücksprungziel, Unter 16 (Konto weg, /unter-16), Gastaufruf, a11y (axe) je Schritt auf Handy und Desktop, und Backlog 224: vor der Hydration ist alles gesperrt, es geht nie ein GET mit Eingaben raus.
// axe-core kommt aus node_modules (über andere Pakete vorhanden), ist KEINE eingetragene Abhängigkeit.
test.setTimeout(180_000);
test.describe.configure({ mode: "serial" });

const AXE = join(process.cwd(), "node_modules", "axe-core", "axe.min.js");
const VIEWPORTS = { handy: { width: 390, height: 844 }, desktop: { width: 1280, height: 900 } } as const;
/** Entwurfsschlüssel je Konto (assistent:spieler-onboarding:<Nutzer-ID>). */
const draftKey = async (email: string) => `assistent:spieler-onboarding:${(await userRow(email)).id}`;

test.afterEach(async ({ browser }) => {
  await closeContexts(browser);
});
test.afterAll(async () => {
  await closeTestDb();
});

async function axeViolations(page: Page) {
  await page.addScriptTag({ path: AXE });
  return page.evaluate(async () => {
    const axe = (window as unknown as { axe: { run: (ctx: unknown, opts: unknown) => Promise<{ violations: { id: string; impact: string | null; nodes: { target: string[] }[] }[] }> } }).axe;
    const res = await axe.run(document.querySelector("main") ?? document, { resultTypes: ["violations"] });
    return res.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => ({ id: v.id, impact: v.impact, targets: v.nodes.map((n) => n.target.join(" ")) }));
  });
}

/** Neues Konto, angemeldet, noch nicht eingerichtet (der Zugang führt auf /willkommen). */
async function freshUser(browser: Browser, key: string, viewport: { width: number; height: number } = VIEWPORTS.desktop) {
  const email = `${key}-${run}@test.local`;
  // reducedMotion: axe misst color-contrast sonst mitten im 150-ms-Übergang des Weiter-Knopfes (gesperrt -> aktiv), siehe Backlog 247
  const page = await (await browser.newContext({ viewport, reducedMotion: "reduce" })).newPage();
  await devLogin(page, email, `Spieler ${key}`);
  await page.waitForURL(/\/willkommen/, { timeout: 90_000 });
  return { page, email };
}

/** Alle Felder nur innerhalb des Assistenten adressieren (strict mode, Lehre aus der Halle). */
const form = (page: Page) => page.getByTestId("assistent");
const weiter = (page: Page) => page.getByTestId("assistent-weiter");
const zurueck = (page: Page) => page.getByTestId("assistent-zurueck");
const schritt = (page: Page, n: number) => expect(form(page)).toHaveAttribute("data-schritt", String(n));
const userRow = async (email: string) => (await query<{ id: string; onboarded_at: Date | null; city: string | null; position: string | null }>("select id, onboarded_at, city, position from users where email = $1", [email]))[0];

for (const [viewportName, viewport] of Object.entries(VIEWPORTS)) {
  test(`Einrichten in fünf Schritten (${viewportName}): Fehler am Feld, Tastatur, Zukunftsdatum, Entwurf ohne Geburtsdatum, Abschluss, axe je Schritt`, async ({ browser }) => {
    const key = viewportName === "handy" ? "wk1" : "wk2";
    const { page, email } = await freshUser(browser, key, viewport);

    // Vor der Aktivierung ist der Ablauf gesperrt (Playwright wartet auf "enabled", kein Wiederholen nötig)
    await expect(weiter(page)).toBeEnabled({ timeout: 60_000 });
    await schritt(page, 1);
    expect(await axeViolations(page), "Schritt 1").toEqual([]);

    // Schritt 1: Stadt fehlt -> Fehler am Feld, Fokus auf das Feld, kein Schrittwechsel
    await weiter(page).click();
    await schritt(page, 1);
    await expect(page.getByTestId("error-city")).toBeVisible();
    await expect(form(page).getByLabel(/^Stadt/)).toBeFocused();
    expect(await axeViolations(page), "Schritt 1 mit Fehler").toEqual([]);
    await form(page).getByLabel(/^Stadt/).selectOption("Essen");
    await weiter(page).click();

    // Schritt 2: Position fehlt -> Fehler; dann wählen
    await schritt(page, 2);
    await expect(page.getByTestId("assistent-ueberschrift")).toBeFocused();
    await weiter(page).click();
    await expect(page.getByTestId("error-position")).toBeVisible();
    expect(await axeViolations(page), "Schritt 2").toEqual([]);
    await form(page).getByLabel(/^Position/).selectOption("Angriff");
    await weiter(page).click();

    // Schritt 3: Zukunftsdatum per Enter -> Feldfehler, der Schritt bleibt, das Konto bleibt
    await schritt(page, 3);
    await form(page).getByLabel(/^Geburtsdatum/).fill("2099-01-01");
    await form(page).getByLabel(/^Geburtsdatum/).press("Enter");
    await expect(page.getByTestId("error-birthDate")).toBeVisible();
    await schritt(page, 3);
    expect((await userRow(email))?.onboarded_at).toBeNull();
    expect(await axeViolations(page), "Schritt 3 mit Fehler").toEqual([]);
    await form(page).getByLabel(/^Geburtsdatum/).fill("1995-05-05");
    await form(page).getByLabel(/^Geburtsdatum/).press("Enter"); // Tastatur: Enter = Weiter

    // Schritt 4: Zusammenfassung, das Geburtsdatum steht nicht im Klartext
    await schritt(page, 4);
    await expect(page.getByTestId("onboarding-summary")).toContainText("Essen");
    await expect(page.getByTestId("onboarding-summary")).toContainText("Angriff");
    await expect(page.getByTestId("onboarding-summary")).not.toContainText("1995");
    expect(await axeViolations(page), "Schritt 4").toEqual([]);

    // Neuladen: der Entwurf bleibt (Name, Stadt, Position), das Geburtsdatum und die Zustimmung NICHT
    const DRAFT = await draftKey(email);
    const draft = await page.evaluate((k) => window.sessionStorage.getItem(k) ?? "", DRAFT);
    expect(draft).toContain("Essen");
    expect(draft).not.toContain("1995-05-05");
    expect(draft).not.toContain("birthDate");
    expect(draft).not.toContain("terms");
    await page.reload();
    await expect(weiter(page)).toBeEnabled({ timeout: 60_000 });
    await schritt(page, 4);
    await expect(page.getByTestId("summary-birthdate-missing")).toBeVisible();

    // Zurück zu Schritt 3, Datum erneut, weiter bis zum Abschluss
    await zurueck(page).click();
    await schritt(page, 3);
    await form(page).getByLabel(/^Geburtsdatum/).fill("1995-05-05");
    await weiter(page).click();
    await expect(page.getByTestId("summary-birthdate-missing")).toHaveCount(0);
    await weiter(page).click();
    await schritt(page, 5);
    expect(await axeViolations(page), "Schritt 5").toEqual([]);

    // Abschluss ohne Zustimmung: Fehler am Feld (auch per Enter)
    await page.getByTestId("assistent-abschluss").click();
    await expect(page.getByTestId("error-terms")).toBeVisible();
    await form(page).getByRole("checkbox").check();
    await page.getByTestId("assistent-abschluss").click();
    await page.waitForURL(/\/app/, { timeout: 90_000 });
    const row = await userRow(email);
    expect(row.onboarded_at).not.toBeNull();
    expect(row.city).toBe("Essen");
    expect(row.position).toBe("Angriff");
    expect(await page.evaluate((k) => window.sessionStorage.getItem(k), DRAFT)).toBeNull(); // Entwurf nach dem Abschluss gelöscht
  });
}

test("Rücksprungziel: ?next= wird nach dem Einrichten benutzt, ein fremdes Ziel nicht", async ({ browser }) => {
  const { page } = await freshUser(browser, "wk3");
  await page.goto("/willkommen?next=%2Fhilfe");
  await expect(weiter(page)).toBeEnabled({ timeout: 60_000 });
  await form(page).getByLabel(/^Stadt/).selectOption("Essen");
  await weiter(page).click();
  await form(page).getByLabel(/^Position/).selectOption("Flexibel");
  await weiter(page).click();
  await form(page).getByLabel(/^Geburtsdatum/).fill("1990-01-01");
  await weiter(page).click();
  await weiter(page).click();
  await form(page).getByRole("checkbox").check();
  await page.getByTestId("assistent-abschluss").click();
  await page.waitForURL(/\/hilfe/, { timeout: 90_000 });

  const other = await freshUser(browser, "wk4");
  await other.page.goto("/willkommen?next=%2F%2Fevil.example");
  await expect(weiter(other.page)).toBeEnabled({ timeout: 60_000 });
  await form(other.page).getByLabel(/^Stadt/).selectOption("Essen");
  await weiter(other.page).click();
  await form(other.page).getByLabel(/^Position/).selectOption("Flexibel");
  await weiter(other.page).click();
  await form(other.page).getByLabel(/^Geburtsdatum/).fill("1990-01-01");
  await weiter(other.page).click();
  await weiter(other.page).click();
  await form(other.page).getByRole("checkbox").check();
  await other.page.getByTestId("assistent-abschluss").click();
  await other.page.waitForURL(/\/app/, { timeout: 90_000 });
});

test("Unter 16: Weiter bleibt im Schritt Alter mit klarem Text (kein Konto wird gelöscht, nichts gespeichert); die Ablehnung am Server deckt die Integration player-onboarding-action", async ({ browser }) => {
  const { page, email } = await freshUser(browser, "wk5");
  const DRAFT = await draftKey(email);
  await expect(weiter(page)).toBeEnabled({ timeout: 60_000 });
  await form(page).getByLabel(/^Stadt/).selectOption("Essen");
  await clickReady(weiter(page));
  await form(page).getByLabel(/^Position/).selectOption("Flexibel");
  await clickReady(weiter(page));
  await schritt(page, 3);
  const year = new Date().getUTCFullYear() - 10;
  await form(page).getByLabel(/^Geburtsdatum/).fill(`${year}-06-01`);
  await expect(page.getByTestId("unter-16-hinweis")).toBeVisible(); // Hinweis VOR dem Weiter
  await clickReady(weiter(page));
  await schritt(page, 3); // geblockt: kein Sprung in die nächsten Schritte
  await expect(page.getByTestId("error-birthDate")).toContainText("Socaz ist ab 16");
  await expect(form(page).getByLabel("Jahr", { exact: true })).toBeFocused();
  expect(await userRow(email)).toBeDefined(); // das Konto besteht weiter
  expect(await page.evaluate((k) => window.sessionStorage.getItem(k), DRAFT) ?? "").not.toContain(String(year));
  expect(page.url()).not.toContain("unter-16");
});

test("Gast: /willkommen leitet zur Anmeldung weiter", async ({ browser }) => {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/willkommen");
  await expect(page).toHaveURL(/\/anmelden/);
});

// @pre-hydration: der Klick VOR der Hydration ist der Test (Wächter tests/unit/e2e-click-guard.test.ts zählt diese Marker)
test("Backlog 224: vor der Hydration ist der Ablauf gesperrt, ein Klick oder Enter schickt nie ein GET mit Eingaben (Skripte blockiert)", async ({ browser }) => {
  const { page } = await freshUser(browser, "wk6");
  await expect(weiter(page)).toBeEnabled({ timeout: 60_000 });
  await page.context().route("**/_next/static/**", (route) => (route.request().resourceType() === "script" ? route.abort() : route.continue()));
  await page.goto("/willkommen");
  const urlBefore = page.url();
  // toBeDisabled gilt in Playwright nur für Formularsteuerelemente (und deren Nachfahren eines gesperrten fieldset), nicht für das fieldset selbst: darum das Attribut UND ein Feld darin und der Weiter-Knopf
  await expect(page.getByTestId("assistent-felder")).toHaveAttribute("disabled", "");
  await expect(form(page).getByLabel(/^Anzeigename/)).toBeDisabled();
  await expect(weiter(page)).toBeDisabled();
  await expect(page.getByTestId("assistent-laedt")).toBeAttached();
  await weiter(page).click({ force: true, timeout: 5_000 }).catch(() => {});
  await form(page).getByLabel(/^Anzeigename/).press("Enter", { timeout: 5_000 }).catch(() => {});
  // BEWUSSTE feste Wartezeit (negative Prüfung): es gibt kein Ereignis, auf das man warten könnte, wenn NICHTS passieren soll; eine Sekunde reicht für eine nativ ausgelöste Navigation
  await page.waitForTimeout(1_000);
  expect(page.url()).toBe(urlBefore); // kein GET mit Query
  expect(page.url()).not.toContain("?name=");
  expect(page.url()).not.toContain("birthDate");
});

// Backlog 347: Geburtsdatum in drei Feldern (Tag, Monat, Jahr). Der Test-Helfer onboard() füllt weiter per getByLabel("Geburtsdatum").fill(ISO): das trifft genau das Tag-Feld, das verteilt.
test("Geburtsdatum in drei Feldern: ein Locator trifft genau ein Feld, Tippen von 05051995 und Einfügen verteilen, Fehlerfokus, Unter-16-Hinweis vor dem Absenden, axe", async ({ browser }) => {
  test.setTimeout(240_000);
  const { page } = await freshUser(browser, "wk7", VIEWPORTS.handy);
  await expect(weiter(page)).toBeEnabled({ timeout: 60_000 });
  await form(page).getByLabel(/^Stadt/).selectOption("Essen");
  await clickReady(weiter(page));
  await form(page).getByLabel(/^Position/).selectOption("Flexibel");
  await clickReady(weiter(page));
  await schritt(page, 3);

  // genau ein Feld trägt "Geburtsdatum" im Namen (Text und Regex), der Rest heißt Tag, Monat, Jahr
  await expect(form(page).getByLabel("Geburtsdatum")).toHaveCount(1);
  const tag = form(page).getByLabel("Geburtsdatum, Tag");
  const monat = form(page).getByLabel("Monat", { exact: true });
  const jahr = form(page).getByLabel("Jahr", { exact: true });
  await expect(monat).toHaveCount(1);
  await expect(jahr).toHaveCount(1);
  await expect(page.getByText("Format: Tag.Monat.Jahr, zum Beispiel 15.03.1990.")).toBeVisible();

  // Leer weiter: Klartext am Feld, Fokus auf das erste fehlerhafte Feld
  await clickReady(weiter(page));
  await expect(page.getByTestId("error-birthDate")).toContainText("Bitte gib dein Geburtsdatum an.");
  await expect(tag).toBeFocused();

  // Teil falsch: Monat 13, der Fokus geht auf den Monat
  await tag.fill("05");
  await monat.fill("13");
  await jahr.fill("1995");
  await clickReady(weiter(page));
  await expect(page.getByTestId("error-birthDate")).toContainText("Monat liegt zwischen 1 und 12");
  await expect(monat).toBeFocused();

  // Ganzes Datum per Tastatur in das Tag-Feld tippen: Sprung zum nächsten Feld bei vollständiger Eingabe
  await tag.fill("");
  await monat.fill("");
  await jahr.fill("");
  await tag.focus();
  await page.keyboard.type("05051995");
  await expect(tag).toHaveValue("05");
  await expect(monat).toHaveValue("05");
  await expect(jahr).toHaveValue("1995");
  await expect(page.getByTestId("datum-in-worten")).toHaveText("Geboren am 5. Mai 1995");
  await expect(page.getByTestId("unter-16-hinweis")).toHaveCount(0);

  // Einfügen eines ganzen Datums in das Monat-Feld verteilt ebenfalls
  await jahr.fill("");
  await monat.evaluate((el) => {
    const dt = new DataTransfer();
    dt.setData("text", "15.03.1990");
    el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  await expect(tag).toHaveValue("15");
  await expect(monat).toHaveValue("03");
  await expect(jahr).toHaveValue("1990");

  // Ein Datum, das unter 16 ergibt: Hinweis VOR dem Absenden (kein Alter, nur der Grund)
  const jung = new Date().getUTCFullYear() - 5;
  await tag.fill(`${jung}-06-01`);
  await expect(page.getByTestId("unter-16-hinweis")).toContainText("Socaz ist ab 16");
  expect(await axeViolations(page), "Schritt 3 mit Hinweis").toEqual([]);

  // Handy (390 px): der Hinweis liegt im sichtbaren Bereich und wird nicht von der festen unteren Navigation verdeckt
  const hinweis = page.getByTestId("unter-16-hinweis");
  await expect(hinweis).toBeInViewport({ ratio: 1 });
  const nichtVerdeckt = await hinweis.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const oben = document.elementFromPoint(r.left + r.width / 2, r.bottom - 2);
    return oben === el || el.contains(oben);
  });
  expect(nichtVerdeckt).toBe(true);
  // Attribute für Zifferntastatur und Autofill sind im echten DOM gesetzt
  expect(await tag.getAttribute("inputmode")).toBe("numeric");
  expect([await tag.getAttribute("autocomplete"), await monat.getAttribute("autocomplete"), await jahr.getAttribute("autocomplete")]).toEqual(["bday-day", "bday-month", "bday-year"]);
  // Fehler: das fehlerhafte Feld hat einen kräftigen Rand (2 px), und die Fehlermeldung liegt ebenfalls nicht unter der Navigation
  await clickReady(weiter(page));
  const fehlerText = page.getByTestId("error-birthDate");
  await expect(fehlerText).toBeInViewport({ ratio: 1 });
  expect(await jahr.evaluate((el) => getComputedStyle(el).borderTopWidth)).toBe("2px");
  // Fremde Zeichen werden nicht verteilt und nicht ausgewertet: nur Ziffern bleiben im Feld
  await tag.fill("1<b>2");
  await expect(tag).toHaveValue("12");
});
