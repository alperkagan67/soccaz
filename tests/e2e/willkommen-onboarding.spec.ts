import { randomBytes } from "node:crypto";
import { join } from "node:path";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { clickReady } from "./flows";
import { closeContexts, closeTestDb, createTeam, devLogin, onboard, run, teamIdByName } from "./helpers";
import { query, setPlatformSetting } from "./helpers-db";

// 013 v3 AC-26, Paket 4c: Spieler-Onboarding "Willkommen" Schritt für Schritt auf /willkommen (Baustein Assistent). Nur CI (Shard in tests/e2e-shards.json).
// Vier Schritte: Du (Name, Stadt), Alter, Dein Start (Position, Profil für Gäste ab 18, Einstiegsweiche ohne Einladungslink), Los geht's (Kurzzeile, Zustimmung); die Zusammenfassung entfällt.
// Geprüft: Weiter/Zurück, Fehler am Feld mit Fokus, Tastatur (Enter), Zukunftsdatum = Feldfehler (Konto bleibt), Entwurf nach dem Neuladen OHNE Geburtsdatum, Zustimmung und Weg (Rolle),
// Abschluss, Rücksprungziel, Unter 16 (Konto weg, /unter-16), Gastaufruf, Profil für Gäste (ab 18 Pflichtwahl, darunter keine), die drei Wege der Einstiegsweiche, a11y (axe) je Schritt auf Handy und Desktop,
// und Backlog 224: vor der Hydration ist alles gesperrt, es geht nie ein GET mit Eingaben raus. axe-core kommt aus node_modules (über andere Pakete vorhanden), ist KEINE eingetragene Abhängigkeit.
test.setTimeout(180_000);
test.describe.configure({ mode: "serial" });

const AXE = join(process.cwd(), "node_modules", "axe-core", "axe.min.js");
const VIEWPORTS = { handy: { width: 390, height: 844 }, desktop: { width: 1280, height: 900 } } as const;
/** Entwurfsschlüssel je Konto (assistent:spieler-onboarding-v2:<Nutzer-ID>). */
const draftKey = async (email: string) => `assistent:spieler-onboarding-v2:${(await userRow(email)).id}`;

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
const userRow = async (email: string) =>
  (
    await query<{ id: string; onboarded_at: Date | null; city: string | null; position: string | null; profile_public: boolean; rankings_visible: boolean; profile_guest_visible: boolean; profile_guest_decided_at: Date | null }>(
      "select id, onboarded_at, city, position, profile_public, rankings_visible, profile_guest_visible, profile_guest_decided_at from users where email = $1",
      [email],
    )
  )[0];

/** Schritt 1 und 2 (Stadt, Geburtsdatum) bis zum Schritt „Dein Start“. */
async function bisDeinSpiel(page: Page, geburtsdatum = "1995-05-05") {
  await expect(weiter(page)).toBeEnabled({ timeout: 60_000 });
  await form(page).getByLabel(/^Stadt/).selectOption("Essen");
  await clickReady(weiter(page));
  await schritt(page, 2);
  await form(page).getByLabel(/^Geburtsdatum/).fill(geburtsdatum);
  await clickReady(weiter(page));
  await schritt(page, 3);
}

for (const [viewportName, viewport] of Object.entries(VIEWPORTS)) {
  test(`Einrichten in vier Schritten (${viewportName}): Fehler am Feld, Tastatur, Zukunftsdatum, Entwurf ohne Geburtsdatum, Abschluss, axe je Schritt`, async ({ browser }) => {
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

    // Schritt 2 (Alter, VOR dem Spiel): Zukunftsdatum per Enter -> Feldfehler, der Schritt bleibt, das Konto bleibt
    await schritt(page, 2);
    await expect(page.getByTestId("assistent-ueberschrift")).toBeFocused();
    await form(page).getByLabel(/^Geburtsdatum/).fill("2099-01-01");
    await form(page).getByLabel(/^Geburtsdatum/).press("Enter");
    await expect(page.getByTestId("error-birthDate")).toBeVisible();
    await schritt(page, 2);
    expect((await userRow(email))?.onboarded_at).toBeNull();
    expect(await axeViolations(page), "Schritt 2 mit Fehler").toEqual([]);
    await form(page).getByLabel(/^Geburtsdatum/).fill("1995-05-05");
    await form(page).getByLabel(/^Geburtsdatum/).press("Enter"); // Tastatur: Enter = Weiter

    // Schritt 3 (Dein Start): ohne Wahl drei Fehler am Feld (Position, Profil für Gäste ab 18, Einstieg), Fokus auf das erste
    await schritt(page, 3);
    await expect(page.getByTestId("assistent-ueberschrift")).toBeFocused();
    await weiter(page).click();
    await schritt(page, 3);
    await expect(page.getByTestId("error-position")).toBeVisible();
    await expect(page.getByTestId("error-gastProfil")).toBeVisible();
    await expect(page.getByTestId("error-rolle")).toBeVisible();
    expect(await axeViolations(page), "Schritt 3 mit Fehlern").toEqual([]);
    // nichts ist vorausgewählt
    await expect(form(page).getByRole("radio", { checked: true })).toHaveCount(0);
    await form(page).getByLabel(/^Position/).selectOption("Angriff");
    await form(page).getByRole("radio", { name: /^Nein/ }).check();
    await form(page).getByRole("radio", { name: /Erst mal umschauen/ }).check();
    await expect(page.getByTestId("rolle-umschauen-hinweis")).toBeVisible(); // kein Team = keine Spiele
    expect(await axeViolations(page), "Schritt 3").toEqual([]);
    await weiter(page).click();

    // Schritt 4: Kurzzeile statt Zusammenfassung, das Geburtsdatum steht nicht im Klartext
    await schritt(page, 4);
    await expect(page.getByTestId("onboarding-kurz-text")).toContainText("Essen");
    await expect(page.getByTestId("onboarding-kurz-text")).toContainText("Sturm"); // Anzeigewort (eine Quelle: src/lib/position-anzeige.ts), gespeichert bleibt Angriff
    await expect(page.getByTestId("onboarding-kurz-text")).toContainText("Geburtsdatum eingegeben");
    await expect(page.getByTestId("onboarding-kurz")).not.toContainText("1995");
    expect(await axeViolations(page), "Schritt 4").toEqual([]);

    // Neuladen: der Entwurf bleibt (Name, Stadt, Position, Profil-Wahl), das Geburtsdatum, die Zustimmung und der Weg NICHT
    const DRAFT = await draftKey(email);
    const draft = await page.evaluate((k) => window.sessionStorage.getItem(k) ?? "", DRAFT);
    expect(draft).toContain("Essen");
    expect(draft).not.toContain("1995-05-05");
    expect(draft).not.toContain("birthDate");
    expect(draft).not.toContain("terms");
    expect(draft).not.toContain("umschauen"); // die Rolle wird nirgends gespeichert
    await page.reload();
    await expect(page.getByTestId("assistent-abschluss")).toBeEnabled({ timeout: 60_000 }); // letzter Schritt: kein Weiter, sondern Los geht's
    await schritt(page, 4);
    await expect(page.getByTestId("summary-birthdate-missing")).toBeVisible();

    // „Ändern“ springt zum ersten Schritt; zurück zu Schritt 2: Datum erneut; Schritt 3: der Weg fehlt nach dem Neuladen (nicht gespeichert) und wird neu gewählt
    await zurueck(page).click();
    await schritt(page, 3);
    await expect(form(page).getByLabel(/^Position/)).toHaveValue("Angriff"); // Position aus dem Entwurf
    await zurueck(page).click();
    await schritt(page, 2);
    await form(page).getByLabel(/^Geburtsdatum/).fill("1995-05-05");
    await weiter(page).click();
    await schritt(page, 3);
    await expect(form(page).getByRole("radio", { name: /^Nein/ })).toBeChecked(); // Profil-Wahl aus dem Entwurf
    await weiter(page).click();
    await expect(page.getByTestId("error-rolle")).toBeVisible(); // der Weg war nicht gespeichert
    await form(page).getByRole("radio", { name: /Erst mal umschauen/ }).check();
    await weiter(page).click();
    await schritt(page, 4);
    await expect(page.getByTestId("summary-birthdate-missing")).toHaveCount(0);
    expect(await axeViolations(page), "Schritt 4 nach dem Neuladen").toEqual([]);

    // Abschluss ohne Zustimmung: Fehler am Feld (auch per Enter)
    await page.getByTestId("assistent-abschluss").click();
    await expect(page.getByTestId("error-terms")).toBeVisible();
    await form(page).getByRole("checkbox").check();
    await page.getByTestId("assistent-abschluss").click();
    await page.waitForURL(/\/app$/, { timeout: 90_000 });
    const row = await userRow(email);
    expect(row.onboarded_at).not.toBeNull();
    expect(row.city).toBe("Essen");
    expect(row.position).toBe("Angriff");
    expect(row.profile_guest_visible).toBe(false); // „Nein“ gewählt
    expect(row.profile_guest_decided_at).not.toBeNull();
    expect(await page.evaluate((k) => window.sessionStorage.getItem(k), DRAFT)).toBeNull(); // Entwurf nach dem Abschluss gelöscht
  });
}

// Backlog 627/628: am Handy verdeckt keine Knopfleiste den Erklärsatz; Fortschrittsliste und „Pflichtfeld“ sind mindestens 14 px groß, in beiden Looks
for (const look of [false, true]) {
  test(`Handy, ${look ? "neuer" : "alter"} Look: Erklärsatz frei, Fortschritt und „Pflichtfeld“ mindestens 14 px`, async ({ browser }) => {
    await setPlatformSetting("look_start_enabled", look);
    try {
      const { page } = await freshUser(browser, look ? "wk627an" : "wk627aus", VIEWPORTS.handy);
      await expect(weiter(page)).toBeEnabled({ timeout: 60_000 });
      const zuKlein = () =>
        form(page).evaluate((wurzel) =>
          [...wurzel.querySelectorAll("ol li, ol li span, label span, legend span")]
            .filter((el) => el.getClientRects().length > 0 && (el.closest("ol") !== null || el.textContent?.trim() === "Pflichtfeld"))
            .filter((el) => el.getBoundingClientRect().width > 2 && parseFloat(getComputedStyle(el).fontSize) < 14)
            .map((el) => `${el.tagName} ${getComputedStyle(el).fontSize} ${(el.textContent ?? "").trim().slice(0, 30)}`),
        );
      expect(await zuKlein(), "Schritt 1").toEqual([]);
      if (look) {
        // die Leiste liegt im Fluss: sie kann nichts überdecken, auch auf keinem späteren Schritt
        await expect(page.locator(".ak-willkommen .ak-aktionen")).toHaveCSS("position", "static");
      } else {
        await bisDeinSpiel(page);
        await form(page).getByRole("radio", { name: /Erst mal umschauen/ }).check();
        const satz = page.getByTestId("rolle-umschauen-hinweis");
        await satz.evaluate((el) => el.scrollIntoView({ block: "end" }));
        expect(await satz.evaluate((el) => { const r = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(r.left + r.width / 2, r.bottom - 3)); })).toBe(true);
        expect(await zuKlein(), "Schritt 3").toEqual([]);
      }
    } finally {
      await setPlatformSetting("look_start_enabled", false);
    }
  });
}

test("Rücksprungziel: ?next= wird nach dem Einrichten benutzt (Weg „Erst mal umschauen“), ein fremdes Ziel nicht", async ({ browser }) => {
  const { page } = await freshUser(browser, "wk3");
  await page.goto("/willkommen?next=%2Fhilfe");
  await expect(weiter(page)).toBeEnabled({ timeout: 60_000 });
  await onboard(page, "1990-01-01");
  await page.waitForURL(/\/hilfe/, { timeout: 90_000 });

  const other = await freshUser(browser, "wk4");
  await other.page.goto("/willkommen?next=%2F%2Fevil.example");
  await expect(weiter(other.page)).toBeEnabled({ timeout: 60_000 });
  await onboard(other.page, "1990-01-01");
  await other.page.waitForURL(/\/app$/, { timeout: 90_000 });
});

test("Wer darf dein Profil sehen: Pflichtwahl für alle (nichts vorausgewählt), neue Profile privat, Gäste nur ab 18, Ranglisten unter 18 aus", async ({ browser }) => {
  // ab 18, „Auch Gäste“: Mitglieder und Gäste, in den Ranglisten
  const { page, email } = await freshUser(browser, "wk8");
  await bisDeinSpiel(page);
  for (const name of [/^Nein, nur ich/, /^Angemeldete Mitglieder/, /^Auch Gäste/]) await expect(form(page).getByRole("radio", { name })).not.toBeChecked();
  await expect(form(page).getByText("Name, Profilbild, Stadt, Position, Statistik (Spiele, Siege, Unentschieden, Niederlagen, Tore, Rang in der Stadt), Spielstärke (Elo), Abzeichen (auch das Profi-Kennzeichen)", { exact: false })).toBeVisible();
  await form(page).getByLabel(/^Position/).selectOption("Mittelfeld");
  await form(page).getByRole("radio", { name: /Erst mal umschauen/ }).check();
  await clickReady(weiter(page));
  await expect(page.getByTestId("error-gastProfil")).toContainText("Bitte wähle, wer dein Profil sehen darf");
  await form(page).getByRole("radio", { name: /^Auch Gäste/ }).check();
  await clickReady(weiter(page));
  await schritt(page, 4);
  await form(page).getByRole("checkbox").check();
  await clickReady(page.getByTestId("assistent-abschluss"));
  await page.waitForURL(/\/app$/, { timeout: 90_000 });
  const row = await userRow(email);
  expect([row.profile_public, row.profile_guest_visible, row.rankings_visible]).toEqual([true, true, true]);
  expect(row.profile_guest_decided_at).not.toBeNull();

  // ab 18, „Nein, nur ich“: privat, nicht für Gäste, aber in den Ranglisten (mit Namen)
  const privat = await freshUser(browser, "wk13");
  await bisDeinSpiel(privat.page);
  await form(privat.page).getByLabel(/^Position/).selectOption("Abwehr");
  await form(privat.page).getByRole("radio", { name: /^Nein, nur ich/ }).check();
  await form(privat.page).getByRole("radio", { name: /Erst mal umschauen/ }).check();
  await clickReady(weiter(privat.page));
  await schritt(privat.page, 4);
  await form(privat.page).getByRole("checkbox").check();
  await clickReady(privat.page.getByTestId("assistent-abschluss"));
  await privat.page.waitForURL(/\/app$/, { timeout: 90_000 });
  const rowPrivat = await userRow(privat.email);
  expect([rowPrivat.profile_public, rowPrivat.profile_guest_visible, rowPrivat.rankings_visible]).toEqual([false, false, true]);

  // unter 18 (aber ab 16): keine Gäste-Freigabe angeboten, auch hier Pflichtwahl; in den Ranglisten aus
  const jung = await freshUser(browser, "wk9");
  const jahr = new Date().getUTCFullYear() - 17;
  await bisDeinSpiel(jung.page, `${jahr}-01-01`);
  await expect(form(jung.page).getByRole("radio", { name: /^Auch Gäste/ })).toHaveCount(0);
  await expect(form(jung.page).getByRole("radio", { name: /^Angemeldete Mitglieder/ })).not.toBeChecked();
  await form(jung.page).getByLabel(/^Position/).selectOption("Abwehr");
  await form(jung.page).getByRole("radio", { name: /Erst mal umschauen/ }).check();
  await clickReady(weiter(jung.page));
  await expect(jung.page.getByTestId("error-gastProfil")).toBeVisible();
  await form(jung.page).getByRole("radio", { name: /^Angemeldete Mitglieder/ }).check();
  await clickReady(weiter(jung.page));
  await schritt(jung.page, 4);
  await form(jung.page).getByRole("checkbox").check();
  await clickReady(jung.page.getByTestId("assistent-abschluss"));
  await jung.page.waitForURL(/\/app$/, { timeout: 90_000 });
  const rowJung = await userRow(jung.email);
  expect([rowJung.profile_public, rowJung.profile_guest_visible, rowJung.rankings_visible]).toEqual([true, false, false]);
  expect(rowJung.profile_guest_decided_at).not.toBeNull();
});

/** Team mit einem gültigen Einladungstoken (wie die Erzeugung: 16 Byte als base64url). */
async function teamMitEinladung(browser: Browser, key: string) {
  const captain = await (await browser.newContext()).newPage();
  await devLogin(captain, `${key}-${run}@test.local`, `Spieler ${key}`);
  await captain.waitForURL(/\/willkommen/, { timeout: 90_000 });
  await onboard(captain, "1990-01-01");
  await captain.waitForURL(/\/app$/, { timeout: 90_000 });
  const teamName = `Weiche FC ${key} ${run}`;
  await createTeam(captain, teamName);
  const teamId = await teamIdByName(teamName);
  const token = randomBytes(16).toString("base64url");
  const [{ id }] = await query<{ id: string }>("select id from users where email = $1", [`${key}-${run}@test.local`]);
  await query("insert into invites (token, team_id, created_by, expires_at) values ($1, $2, $3, now() + interval '7 days')", [token, teamId, id]);
  return { teamName, token, slug: (await query<{ slug: string }>("select slug from teams where id = $1", [teamId]))[0].slug };
}

test("Einstiegsweiche: „Ich werde selbst Captain“ führt nach dem Willkommen zu „Team gründen“ (mit Rückkehr zum Ziel), nichts wird am Nutzer gespeichert", async ({ browser }) => {
  const { page } = await freshUser(browser, "wk10");
  await bisDeinSpiel(page);
  await form(page).getByLabel(/^Position/).selectOption("Flexibel");
  await form(page).getByRole("radio", { name: /^Nein/ }).check();
  await form(page).getByRole("radio", { name: /Ich werde selbst Captain/ }).check();
  await expect(page.getByTestId("rolle-captain-hinweis")).toBeVisible();
  await clickReady(weiter(page));
  await schritt(page, 4);
  await form(page).getByRole("checkbox").check();
  await clickReady(page.getByTestId("assistent-abschluss"));
  await page.waitForURL(/\/app\/teams\/neu/, { timeout: 90_000 });
  expect(new URL(page.url()).searchParams.get("next")).toBe("/app"); // zurück zum ursprünglichen Ziel
});

test("Einstiegsweiche: „Ich wurde eingeladen“ prüft den Link, führt zur Einladung und tritt automatisch bei; ein ungültiger Link bleibt im Schritt", async ({ browser }) => {
  const { teamName, token, slug } = await teamMitEinladung(browser, "wk11c");
  const { page } = await freshUser(browser, "wk11");
  await bisDeinSpiel(page);
  await form(page).getByLabel(/^Position/).selectOption("Torwart");
  await form(page).getByRole("radio", { name: /^Nein/ }).check();
  await form(page).getByRole("radio", { name: /Ich wurde eingeladen/ }).check();
  // ohne geprüften Link kein Weiter
  await clickReady(weiter(page));
  await schritt(page, 3);
  await expect(page.getByTestId("error-einladungslink")).toBeVisible();
  // ein falscher Link: neutrale Meldung, bleibt im Schritt
  await page.getByTestId("einladungslink-eingabe-willkommen").fill("https://fremd.example/einladung/abc");
  await clickReady(page.getByTestId("einladungslink-pruefen-knopf"));
  await expect(page.getByTestId("error-einladungslink")).toBeVisible();
  await expect(page.getByTestId("einladung-vorschau")).toHaveCount(0);
  // der richtige Link: Vorschau mit Teamname, dann weiter
  await page.getByTestId("einladungslink-eingabe-willkommen").fill(`http://127.0.0.1/einladung/${token}`);
  await clickReady(page.getByTestId("einladungslink-pruefen-knopf"));
  await expect(page.getByTestId("einladung-vorschau")).toContainText(teamName);
  await clickReady(weiter(page));
  await schritt(page, 4);
  await expect(page.getByTestId("onboarding-team")).toContainText(`Du trittst ${teamName} bei`); // der letzte Schritt nennt das Team
  await form(page).getByRole("checkbox").check();
  await clickReady(page.getByTestId("assistent-abschluss"));
  // der eingefügte Link ist die ausdrückliche Absicht: nach dem Einrichten tritt die Person von selbst bei, ohne Klick auf „Team beitreten“, mit Bestätigung
  await page.waitForURL(new RegExp(`/teams/${slug}`), { timeout: 90_000 });
  await expect(page.getByTestId("team-beigetreten")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(teamName);
});

test("Ziel ist schon eine Einladung: keine Einstiegsweiche im Schritt „Dein Start“ (die Rolle ist bekannt)", async ({ browser }) => {
  const { token, teamName } = await teamMitEinladung(browser, "wk12c");
  const { page } = await freshUser(browser, "wk12");
  await page.goto(`/willkommen?next=${encodeURIComponent(`/einladung/${token}`)}`);
  await bisDeinSpiel(page);
  await expect(page.getByTestId("rolle-weiche")).toHaveCount(0);
  await form(page).getByLabel(/^Position/).selectOption("Abwehr");
  await form(page).getByRole("radio", { name: /^Nein/ }).check();
  await clickReady(weiter(page)); // ohne Weg-Wahl möglich
  await schritt(page, 4);
  await expect(page.getByTestId("onboarding-team")).toContainText(`Du trittst ${teamName} bei`);
});

test("Unter 16: Weiter bleibt im Schritt Alter mit klarem Text (kein Konto wird gelöscht, nichts gespeichert); die Ablehnung am Server deckt die Integration player-onboarding-action", async ({ browser }) => {
  const { page, email } = await freshUser(browser, "wk5");
  const DRAFT = await draftKey(email);
  await expect(weiter(page)).toBeEnabled({ timeout: 60_000 });
  await form(page).getByLabel(/^Stadt/).selectOption("Essen");
  await clickReady(weiter(page));
  await schritt(page, 2);
  const year = new Date().getUTCFullYear() - 10;
  await form(page).getByLabel(/^Geburtsdatum/).fill(`${year}-06-01`);
  await expect(page.getByTestId("unter-16-hinweis")).toBeVisible(); // Hinweis VOR dem Weiter
  await clickReady(weiter(page));
  await schritt(page, 2); // geblockt: kein Sprung in die nächsten Schritte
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
  await schritt(page, 2);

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

  // Ganzes Datum per Tastatur in das Tag-Feld tippen: Sprung zum nächsten Feld bei vollständiger Eingabe (E5, schon vorhanden)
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
  expect(await axeViolations(page), "Schritt 2 mit Hinweis").toEqual([]);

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
