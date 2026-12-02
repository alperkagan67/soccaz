import { mkdirSync } from "node:fs";
import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { axeMelden } from "./axe-meldung";
import { clickReady } from "./flows";
import { closeContexts, newUser, run } from "./helpers";
import { query, setPlatformSetting, userIdByEmail } from "./helpers-db";

// „Turnier anlegen“ als Assistent (Schalter turnier_assistent_enabled), Look „Flutlicht-Abend“: Teams als Karten, Stadt, Halle mit Preisen, Zeit, Prüfen.
// Mit BILDER_ZIEL=<Ordner> legt der Lauf zusätzlich Bilder jedes Schritts und der Fehler-, Leer- und Zwischenzustände bei 390 und 1440 ab.
const STADT = "Bottrop";
const LEER = "Bielefeld"; // hier legt der Test keine Halle an
const HALLE = `E2E Soccerhalle ${run}`;
const VERSTECKT = `E2E Halle ohne Preis ${run}`;
const BILDER = process.env.BILDER_ZIEL;
const halleIds: string[] = [];

async function halle(name: string, preise: [number, number][]) {
  const [v] = await query<{ id: string }>("insert into venues (name, city, address, is_partner, active, court_count) values ($1, $2, 'Hallenweg 1', true, true, 2) returning id", [name, STADT]);
  halleIds.push(v.id);
  for (const [dauer, preis] of preise) await query("insert into price_rules (venue_id, duration_min, price_cents, cost_cents, valid_from) values ($1, $2, $3, $3, '2020-01-01')", [v.id, dauer, preis]);
}

test.describe.configure({ mode: "serial" });
test.setTimeout(240_000);

test.beforeAll(async () => {
  await halle(HALLE, [[60, 8000], [90, 11000]]);
  await halle(`E2E Arena ${run}`, [[60, 9500], [90, 13000]]);
  await halle(VERSTECKT, []);
  await setPlatformSetting("turnier_assistent_enabled", true);
  await setPlatformSetting("payments_enabled", true); // Preise sind nur bei eingeschalteten Zahlungen zu sehen
});
test.afterAll(async () => {
  await setPlatformSetting("turnier_assistent_enabled", false);
  await setPlatformSetting("payments_enabled", false);
  for (const id of halleIds) await query("update venues set active = false where id = $1", [id]);
});
test.afterEach(async ({ browser }) => {
  await closeContexts(browser);
});

async function veranstalter(page: Page, key: string, admin = false) {
  await newUser(page, key);
  const id = await userIdByEmail(`${key}-${run}@test.local`);
  await query("update users set is_organizer = true, role = $2 where id = $1", [id, admin ? "admin" : "player"]);
  return id;
}

/** Bilder bei 390 und 1440; die Seite wird für das Bild so hoch gemacht wie der Inhalt (die festen Hintergrundebenen füllen dann alles), die klebende Aktionsleiste liegt am Ende. */
async function bild(page: Page, name: string) {
  if (!BILDER) return;
  mkdirSync(BILDER, { recursive: true });
  const vorher = page.viewportSize()!;
  await page.addStyleTag({ content: "nextjs-portal{display:none!important} .ak-aktionen{position:static!important}" });
  for (const [breite, hoehe] of [[390, 844], [1440, 900]]) {
    await page.setViewportSize({ width: breite, height: hoehe });
    await page.waitForTimeout(400);
    const inhalt = await page.evaluate(() => document.documentElement.scrollHeight);
    await page.setViewportSize({ width: breite, height: Math.max(hoehe, inhalt) });
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${BILDER}/${name}-${breite}.png` });
  }
  await page.setViewportSize(vorher);
}

const assistent = (page: Page) => page.getByTestId("assistent");
const schritt = (page: Page, n: number) => expect(assistent(page)).toHaveAttribute("data-schritt", String(n), { timeout: 60_000 });
const weiter = (page: Page) => page.getByTestId("assistent-weiter").click();
const karte = (page: Page, name: string | RegExp) => page.getByRole("radio", { name });

async function schauen(page: Page, testInfo: TestInfo, name: string) {
  await page.waitForTimeout(700); // die Bewegung beim Schrittwechsel ist zu Ende
  await bild(page, name);
  await axeMelden(page, testInfo, `Turnier-Assistent ${name}`);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `${name}: kein seitliches Scrollen`).toBe(true);
}

test("Veranstalter geht die fünf Schritte durch: Karten, eingegrenzt, mit Zurück und Ändern, Preis aus der Halle, keine Anfrage an Google", async ({ browser }, testInfo) => {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  const anfragen: string[] = [];
  page.on("request", (r) => anfragen.push(r.url()));
  const id = await veranstalter(page, "tas");
  await page.goto("/app/turniere/neu");
  await schritt(page, 1);
  await expect(page.getByTestId("plan-hinweis")).toContainText("75 Minuten", { timeout: 60_000 });
  await expect(page.getByTestId("assistent-weiter")).toBeEnabled();
  await page.waitForLoadState("networkidle");

  // Fokussiertes Layout: Kopf, Fuß und Navigation sind weg (nicht nur unsichtbar), der Weg heraus bleibt; Tab landet nur im Assistenten
  await expect(page.locator("header").first()).toBeHidden();
  await expect(page.locator("footer").first()).toBeHidden();
  await expect(page.locator("body > nav").first()).toBeHidden();
  await expect(page.getByTestId("assistent-abbrechen")).toHaveAttribute("href", "/turniere");
  for (let i = 0; i < 14; i++) {
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => !!document.activeElement?.closest("header, footer, body > nav")), `Tab ${i + 1} landet nie in Kopf, Fuß oder Navigation`).toBe(false);
    if (i < 3) expect(await page.evaluate(() => !!document.activeElement?.closest("[data-testid=assistent]")), `Tab ${i + 1} bleibt im Assistenten`).toBe(true);
  }
  // Der Fokusring ist am Weiter-Knopf sichtbar (Tastatur)
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  for (let i = 0; i < 14 && !(await page.getByTestId("assistent-weiter").evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press("Tab");
  expect(await page.getByTestId("assistent-weiter").evaluate((el) => getComputedStyle(el).outlineStyle + " " + getComputedStyle(el).outlineWidth)).toBe("solid 3px");

  // Teamzahl nur als Karten 4, 6, 8, 12, 16; Pfeiltasten wählen
  await expect(page.getByTestId("assistent-ueberschrift")).toHaveText("Wie viele Teams?");
  // Seitenüberschrift (h1) bleibt im Zugänglichkeitsbaum, auch wenn der Rest der Seite ausgeblendet ist
  await expect(page.getByRole("heading", { level: 1, name: /Turnier anlegen/ })).toHaveCount(1);
  await expect(page.locator("[data-testid^=teams-]")).toHaveCount(5);
  await expect(karte(page, /^8 Teams/)).toBeChecked();
  await karte(page, /^8 Teams/).focus();
  await page.keyboard.press("ArrowRight");
  await expect(karte(page, /^12 Teams/)).toBeChecked();
  await expect(page.getByTestId("plan-hinweis")).toContainText("11 Spiele");
  await schauen(page, testInfo, "1-teams");
  await karte(page, /^8 Teams/).check();
  await expect(page.getByTestId("plan-hinweis")).toContainText("75 Minuten");
  await weiter(page);

  await schritt(page, 2);
  await karte(page, STADT).check();
  await schauen(page, testInfo, "2-stadt");
  await weiter(page);

  await schritt(page, 3);
  await expect(karte(page, new RegExp(HALLE))).toBeVisible();
  await expect(page.getByTestId("halle-option").filter({ hasText: HALLE })).toContainText("60 Min. 80,00");
  await expect(page.getByTestId("halle-option").filter({ hasText: HALLE })).toContainText("90 Min. 110,00");
  await expect(page.getByTestId("halle-nicht-kostenlos")).toBeVisible();
  await expect(assistent(page)).not.toContainText(VERSTECKT);
  await expect(page.getByTestId("hallen-ausgeblendet")).toHaveCount(0);
  await weiter(page); // ohne Wahl geht es nicht weiter
  await schritt(page, 3);
  await expect(page.getByTestId("error-venueId")).toBeVisible();
  await schauen(page, testInfo, "3-halle-fehler");
  await karte(page, new RegExp(HALLE)).focus();
  await page.keyboard.press("Space");
  await schauen(page, testInfo, "3-halle");
  await weiter(page);

  await schritt(page, 4);
  const zeit = page.getByTestId("hallenzeit");
  await expect(zeit).toContainText("1 Std. 15 Min.");
  await clickReady(page.getByRole("button", { name: "Wie lange braucht ihr die Halle?: weniger" }));
  await expect(zeit).toContainText("1 Std.");
  await expect(page.getByTestId("dauer-warnung")).toContainText("15 Minuten länger");
  await schauen(page, testInfo, "4-zeit-warnung");
  for (let i = 0; i < 4; i++) await clickReady(page.getByRole("button", { name: "Wie lange braucht ihr die Halle?: mehr" }));
  await expect(zeit).toContainText("2 Std.");
  await expect(page.getByTestId("kosten-hinweis")).toContainText("160,00");
  await expect(page.getByTestId("zeit-zwischenstand")).toContainText("bestehende Buchungen der Halle werden hier noch nicht berücksichtigt");
  expect(await assistent(page).innerText(), "im Zwischenstand wird nichts als frei oder verfügbar bezeichnet").not.toMatch(/\bfrei(e|en|er)?\b|verfügbar/i);
  // native Datums- und Zeitfelder erst auf Wunsch: zuerst nur Tageskarten und Uhrzeit-Pillen
  await expect(page.locator('input[name="datum"]')).toHaveCount(0);
  await expect(page.locator('input[name="uhrzeit"]')).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Anderes Datum wählen" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Andere Startzeit wählen" })).toBeVisible();
  await weiter(page); // ohne Tag und Zeit geht es nicht weiter
  await schritt(page, 4);
  await expect(page.getByTestId("error-datum")).toBeVisible(); // bei einem Fehler öffnen sich die Felder von selbst
  await schauen(page, testInfo, "4-zeit-fehler");
  await page.locator('input[name="datum-schnell"]').nth(9).check(); // eine Tageskarte
  await expect(page.locator('input[name="datum-schnell"]:checked')).toHaveCount(1);
  // anderer Tag ohne Browserfeld: Zähler mit Wochen- und Tagesschritt, deutsch ausgeschrieben (nie dd.mm.yyyy)
  await clickReady(page.getByRole("button", { name: /Anderer Tag: .*eine Woche später/ }));
  for (let i = 0; i < 4; i++) await clickReady(page.getByRole("button", { name: "Anderer Tag: mehr" }));
  await expect(page.locator('input[name="datum-schnell"]:checked')).toHaveCount(0); // 20 Tage liegen außerhalb der Karten
  await expect(page.getByTestId("datum-zaehler")).toContainText(/(Montag|Dienstag|Mittwoch|Donnerstag|Freitag|Samstag|Sonntag), \d{1,2}\. [A-Za-zäöü]+ \d{4}/);
  await expect(page.locator('input[name="datum"]')).toHaveCount(0); // das Browserfeld bleibt hinter seinem Knopf
  await page.getByRole("radio", { name: "10:00" }).check();
  await expect(page.getByTestId("uhr-zaehler")).toContainText("10:00 Uhr"); // der Fehler beim ersten Weiter hat den Zähler geöffnet
  await clickReady(page.getByRole("button", { name: "Startzeit: mehr" }));
  await expect(page.getByTestId("uhr-zaehler")).toContainText("10:30 Uhr"); // 30-Minuten-Raster
  await clickReady(page.getByRole("button", { name: "Startzeit: weniger" }));
  await expect(page.getByTestId("uhr-zaehler")).toContainText("10:00 Uhr");
  await schauen(page, testInfo, "4-zeit");
  await weiter(page);

  await schritt(page, 5);
  await expect(page.getByTestId("anmeldeschluss-wert")).toContainText("10:00 Uhr");
  await expect(page.getByText("Bis dahin können sich Teams anmelden.")).toBeVisible(); // Begriff erklärt
  // „Ändern“ öffnet Tag und Uhrzeit; ein Zeitpunkt vor jetzt ist nicht möglich (UI hebt auf den frühesten Zeitpunkt an)
  await clickReady(page.getByRole("button", { name: "Anmeldeschluss ändern" }));
  // Untergrenze „nie vor jetzt“, tageszeit-unabhängig: die Untergrenze liest der Test selbst aus dem Browserfeld (min-Attribut = früheste Zeit, die die Seite beim Aufbau berechnet hat).
  // Tag auf die Untergrenze drehen, die Uhrzeit so weit zurück, dass eine Anhebung IMMER nötig ist; dann muss der Wert genau der Untergrenze entsprechen (auch um Mitternacht).
  await clickReady(page.getByRole("button", { name: "Anmeldeschluss direkt eingeben" }));
  const untergrenze = (await page.locator('input[name="registrationDeadlineNativ"]').getAttribute("min")) ?? "";
  expect(untergrenze, "das Browserfeld nennt die früheste Zeit").toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
  const frueher = page.getByRole("button", { name: "Anmeldeschluss: Tag: weniger" });
  for (let i = 0; i < 40 && (await frueher.getAttribute("aria-disabled")) !== "true"; i++) await clickReady(frueher); // an der Untergrenze ist die Taste gesperrt (aria-disabled)
  await expect(frueher).toHaveAttribute("aria-disabled", "true");
  const uhrFrueher = page.getByRole("button", { name: "Anmeldeschluss: Uhrzeit: weniger" });
  for (let i = 0; i < 45 && (await uhrFrueher.getAttribute("aria-disabled")) !== "true"; i++) await clickReady(uhrFrueher); // bis 00:00 (spätestens dort gesperrt); jeder Schritt unter die Untergrenze wird angehoben
  const tagLang = new Intl.DateTimeFormat("de-DE", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${untergrenze.slice(0, 10)}T12:00:00Z`));
  await expect(page.getByTestId("anmeldeschluss-wert"), "Wert = Untergrenze (nie davor)").toContainText(`${tagLang}, ${untergrenze.slice(11)} Uhr`);
  // zurück in die Zukunft (vor dem Beginn), damit das Anlegen unten gültig bleibt
  for (let i = 0; i < 2; i++) await clickReady(page.getByRole("button", { name: /Anmeldeschluss: Tag: .*eine Woche später/ }));
  await expect(page.getByTestId("anmeldeschluss-wert")).not.toContainText(/\d{2}\.\d{2}\.\d{4}/);
  await expect(page.getByTestId("summary-kosten")).toContainText("160,00");
  await expect(page.getByTestId("summary-spiel")).toContainText("15 Min. pro Spiel, 5 Min. Puffer");
  // Spielzeit und Puffer: Standard, in der Zusammenfassung änderbar
  await clickReady(page.getByRole("button", { name: "Spielzeit und Puffer ändern" }));
  await expect(page.getByTestId("spiel-bearbeiten")).toBeVisible();
  await clickReady(page.getByRole("button", { name: "Spielzeit pro Spiel: mehr" }));
  await expect(page.getByTestId("summary-spiel")).toContainText("20 Min. pro Spiel");
  await schauen(page, testInfo, "5-pruefen-spielzeit");
  await clickReady(page.getByRole("button", { name: "Spielzeit pro Spiel: weniger" }));
  await expect(page.getByTestId("summary-spiel")).toContainText("15 Min. pro Spiel");
  await clickReady(page.getByRole("button", { name: "Spielzeit und Puffer ändern" }));

  // Zurück im Browser = ein Schritt zurück, die Eingaben bleiben
  await page.goBack();
  await schritt(page, 4);
  await expect(page.getByRole("radio", { name: "10:00" })).toBeChecked();
  await expect(page).toHaveURL(/\/app\/turniere\/neu$/);
  await weiter(page);
  await schritt(page, 5);

  // Ändern: andere Stadt verwirft die unpassende Halle, und das wird gesagt
  await clickReady(page.getByRole("button", { name: "Stadt ändern" }));
  await schritt(page, 2);
  await karte(page, LEER).check();
  await weiter(page);
  await schritt(page, 3);
  await expect(page.getByTestId("halle-verworfen")).toContainText(HALLE);
  await expect(page.getByTestId("keine-halle")).toContainText(LEER);
  await expect(page.getByTestId("halle-option")).toHaveCount(0);
  await schauen(page, testInfo, "3-keine-halle");
  await karte(page, /Meine Halle ist nicht dabei/).check();
  await page.getByLabel("Name und Adresse deiner Halle").fill("Sporthalle am Park, Parkweg 3");
  await schauen(page, testInfo, "3-eigene-halle");

  // doch wieder die Partnerhalle
  await page.getByTestId("assistent-zurueck").click();
  await schritt(page, 2);
  await karte(page, STADT).check();
  await weiter(page);
  await schritt(page, 3);
  await karte(page, new RegExp(HALLE)).check();
  await weiter(page);
  await schritt(page, 4);
  await weiter(page);
  await schritt(page, 5);
  await clickReady(page.getByTestId("assistent-abschluss")); // ohne Namen geht es nicht
  await expect(page.getByTestId("error-name")).toBeVisible();
  await schauen(page, testInfo, "5-pruefen-fehler");
  await page.getByLabel("Name des Turniers").fill(`Hallencup ${STADT}`);
  await schauen(page, testInfo, "5-pruefen");
  await clickReady(page.getByRole("button", { name: "Turnier anlegen" }));
  await page.waitForURL(/\/app\/turniere\/neu\/fertig\/[0-9a-f-]{36}$/, { timeout: 90_000 });
  const [t] = await query<{ venue_id: string; hourly_cents: number; total_cents: number; city: string }>("select venue_id, hourly_cents, total_cents, city from tournaments where organizer_id = $1", [id]);
  expect(t).toMatchObject({ venue_id: halleIds[0], hourly_cents: 8000, total_cents: 16000, city: STADT });
  await expect(page.getByRole("heading", { name: `Hallencup ${STADT}` })).toBeVisible();
  await expect(page.getByTestId("tournament-link")).toBeVisible();
  await expect(page.locator("body > header")).toBeHidden(); // fokussiertes Layout auch hier
  await expect(page.locator("body > footer")).toBeHidden();
  await page.waitForLoadState("networkidle");
  await schauen(page, testInfo, "6-angelegt");
  await clickReady(page.getByTestId("fertig-zum-turnier"));
  await page.waitForURL(/\/turniere\/[0-9a-f-]{36}$/);
  // Schrift und Bilder kommen vom eigenen Server: keine Anfrage an Google (Netzwerk-Beleg)
  expect(anfragen.filter((u) => /google/i.test(new URL(u).hostname)), "keine Anfrage an Google").toEqual([]);
});

test("Desktop: Turnierkarte rechts wächst mit den Antworten, am Handy gibt es sie nicht; ruhige Bewegung bei prefers-reduced-motion", async ({ browser }, testInfo) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  const page = await context.newPage();
  await veranstalter(page, "tasd");
  await page.goto("/app/turniere/neu");
  await expect(page.getByTestId("assistent-weiter")).toBeEnabled({ timeout: 60_000 });
  const seite = page.getByTestId("assistent-seite");
  await expect(seite).toBeVisible();
  await expect(seite).toContainText("Dein Turnier");
  await expect(seite).toContainText("noch offen");
  await karte(page, /^12 Teams/).check();
  await expect(seite).toContainText("12");
  await schauen(page, testInfo, "1-teams-desktop");
  // ruhige Fassung: nur Einblenden, keine Bewegung
  // die globale Regel der App nimmt bei reduce alle Animationen weg (animation: none); die Fassung des Looks ist höchstens ein Einblenden. Nie eine Bewegung.
  const name = await page.locator(".ak-buehne").evaluate((el) => getComputedStyle(el).animationName);
  expect(["none", "ak-blenden"], `Animation bei reduce: ${name}`).toContain(name);
  expect(await page.locator(".ak-karte").first().evaluate((el) => getComputedStyle(el).animationName)).not.toBe("ak-auf");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(seite).toBeHidden();
});

test("Plattform-Admin sieht ausgeblendete Hallen mit Grund; Zahlungen AUS ohne Preise; Kartenzahlung erklärt die eigene Halle vorab", async ({ browser }, testInfo) => {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await veranstalter(page, "tasadm", true);
  const zurHalle = async () => {
    await page.goto("/app/turniere/neu");
    await expect(page.getByTestId("assistent-weiter")).toBeEnabled({ timeout: 60_000 });
    await weiter(page);
    await schritt(page, 2);
    await karte(page, STADT).check();
    await weiter(page);
    await schritt(page, 3);
  };
  try {
    await zurHalle();
    await page.getByTestId("hallen-ausgeblendet").locator("summary").press("Enter");
    await expect(page.getByTestId("hallen-ausgeblendet")).toContainText(`${VERSTECKT}: kein eigener Preis für 60 Minuten`);
    await schauen(page, testInfo, "3-halle-admin");

    await setPlatformSetting("card_payments_enabled", true);
    await page.evaluate(() => window.sessionStorage.clear());
    await zurHalle();
    await expect(page.getByTestId("halle-eigen")).toContainText("nur ein Turnier ohne Hallenkosten");
    await schauen(page, testInfo, "3-halle-kartenzahlung");

    await setPlatformSetting("card_payments_enabled", false);
    await setPlatformSetting("payments_enabled", false);
    await page.evaluate(() => window.sessionStorage.clear());
    await zurHalle();
    await expect(page.getByTestId("halle-option").filter({ hasText: HALLE })).toContainText("2 Plätze");
    await expect(assistent(page)).not.toContainText("€");
    await schauen(page, testInfo, "3-halle-zahlungen-aus");
  } finally {
    await setPlatformSetting("card_payments_enabled", false);
    await setPlatformSetting("payments_enabled", true);
  }
});

// Leistung am Handy (Meldemodus: Zahlen im Protokoll, kein Fehlschlag): vierfach gedrosselte CPU, Schrittwechsel Teams bis Prüfen, lange Aufgaben und Bildrate
test("Leistung am Handy: Schrittwechsel bei vierfach gedrosselter CPU (Meldemodus)", async ({ browser }, testInfo) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await veranstalter(page, "tasp");
  await page.goto("/app/turniere/neu");
  await expect(page.getByTestId("assistent-weiter")).toBeEnabled({ timeout: 60_000 });
  await page.waitForLoadState("networkidle");
  const cdp = await context.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await page.evaluate(() => {
    const w = window as unknown as { __lang: number[]; __frames: number[] };
    w.__lang = [];
    w.__frames = [];
    new PerformanceObserver((l) => l.getEntries().forEach((e) => w.__lang.push(Math.round(e.duration)))).observe({ entryTypes: ["longtask"] });
    let letzte = performance.now();
    const tick = (t: number) => {
      w.__frames.push(Math.round(t - letzte));
      letzte = t;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await weiter(page);
  await schritt(page, 2);
  await karte(page, STADT).check();
  await weiter(page);
  await schritt(page, 3);
  await karte(page, new RegExp(HALLE)).check();
  await weiter(page);
  await schritt(page, 4);
  await page.locator('input[name="datum-schnell"]').nth(9).check();
  await page.getByRole("radio", { name: "10:00" }).check();
  await weiter(page);
  await schritt(page, 5);
  await page.waitForTimeout(800);
  const m = await page.evaluate(() => {
    const w = window as unknown as { __lang: number[]; __frames: number[] };
    const f = [...w.__frames].sort((a, b) => a - b);
    return { langeAufgaben: w.__lang, laengste: Math.max(0, ...w.__lang), frames: f.length, medianMs: f[Math.floor(f.length / 2)] ?? 0, p95Ms: f[Math.floor(f.length * 0.95)] ?? 0 };
  });
  console.log(`[leistung] CPU 4x gedrosselt, Schritt 1 bis 5: ${JSON.stringify(m)}`);
  await testInfo.attach("leistung", { body: JSON.stringify(m, null, 2), contentType: "application/json" });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
});
