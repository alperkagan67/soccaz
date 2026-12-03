import { encode } from "next-auth/jwt";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { clickReady } from "../flows";
import { closeContexts, closeTestDb, run, seedUser, testDb } from "../helpers";
import { setPlatformSetting } from "../helpers-db";
import { onboardLook } from "../helpers-look";

// Messung der Look-Marker-Lücke im PRODUKTIONSBAU (next build + next start). Meldemodus: keine harte Prüfung, nur eine Tabelle (Weg x Bedingung): Zahl der hellen Einträge im Verlauf des body-Hintergrunds
// und die längste Dauer eines hellen Eintrags in Millisekunden. Läuft nur mit E2E_PROD=1 (gegen E2E_BASE_URL); liegt bewusst in einem Unterordner, damit der Shard-Wächter (tests/e2e/*.spec.ts) und die CI sie nicht aufnehmen.
// Verfahren wie look-neuling.spec.ts (requestAnimationFrame-Schleife), zusätzlich mit Zeitstempel je Eintrag. Hell = Helligkeitssumme >= 150 (Schwelle DUNKEL der Look-Specs), Systemeinstellung hell.
// Anmeldung: der Produktionsbau hat KEINEN Dev-Login (src/auth.ts: isDev). Darum wird die Sitzung wie Auth.js selbst erzeugt: JWT-Cookie mit dem Geheimnis aus der Umgebung (AUTH_SECRET, nur im Speicher, wird nie ausgegeben);
// das Konto wird per Datenbank angelegt. Folge: der Schritt Anmelden -> Willkommen (POST-Weiterleitung) ist hier ein direkter Aufruf von /willkommen, nicht die echte Weiterleitung.
// Aufruf (aus dem Worktree): E2E_PROD=1 E2E_BASE_URL=http://127.0.0.1:3101 node --env-file=.env.local node_modules/@playwright/test/cli.js test tests/e2e/messung/look-flackern-prod.spec.ts --workers=1   (optional E2E_WIEDERHOLUNGEN=5)
const PROD = process.env.E2E_PROD === "1";
const WIEDERHOLUNGEN = Math.max(1, Number(process.env.E2E_WIEDERHOLUNGEN ?? "3"));
const DUNKEL = 150;

test.setTimeout(300_000);
test.skip(!PROD, "Messung nur mit E2E_PROD=1 im Produktionsbau");

type Eintrag = { t: number; pfad: string; bg: string };
type Zeile = { weg: string; bedingung: string; helle: number; langsteMs: number; pfade: string[] };
const tabelle: Zeile[] = [];

test.beforeAll(async () => {
  await setPlatformSetting("look_start_enabled", true);
});
test.afterAll(async () => {
  await setPlatformSetting("look_start_enabled", false);
  await closeTestDb();
  console.log("\n[flackern-prod] Weg | Bedingung | helle Einträge | längste Dauer (ms) | Pfade");
  for (const z of tabelle) console.log(`[flackern-prod] ${z.weg} | ${z.bedingung} | ${z.helle} | ${z.langsteMs.toFixed(0)} | ${z.pfade.join(" ; ") || "keine"}`);
});
test.afterEach(async ({ browser }) => {
  await closeContexts(browser);
});

const helligkeit = (farbe: string): number | null => {
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/.exec(farbe);
  if (!m || (m[4] !== undefined && Number(m[4]) === 0)) return null;
  return Number(m[1]) + Number(m[2]) + Number(m[3]);
};

async function messenVorbereiten(context: BrowserContext) {
  await context.addInitScript(() => {
    const messen = () => {
      try {
        if (document.body) {
          const bg = getComputedStyle(document.body).backgroundColor;
          const alle: { t: number; pfad: string; bg: string }[] = JSON.parse(sessionStorage.getItem("bgzeit") ?? "[]");
          const letzte = alle[alle.length - 1];
          if (!letzte || letzte.bg !== bg || letzte.pfad !== location.pathname) {
            alle.push({ t: performance.timeOrigin + performance.now(), pfad: location.pathname, bg });
            sessionStorage.setItem("bgzeit", JSON.stringify(alle));
          }
        }
      } catch {
        /* ohne Speicher keine Messung: die Auswertung meldet das */
      }
      requestAnimationFrame(messen);
    };
    messen();
  });
}

/** Konto per Datenbank (eingerichtet oder neu) und Sitzungs-Cookie wie Auth.js (JWT, Cookie authjs.session-token, Salz = Cookie-Name). */
async function anmelden(context: BrowserContext, key: string, eingerichtet: boolean) {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET fehlt in der Umgebung (Aufruf mit --env-file)");
  const email = `${key}-${run}@test.local`;
  const id = await seedUser(key, `Spieler ${key}`);
  if (!eingerichtet) await testDb().query("update users set onboarded_at = null, terms_accepted_at = null, age_confirmed_at = null, city = null, position = null where id = $1", [id]);
  // je nach Konfiguration (https-Basis-URL) heißt das Cookie mit oder ohne __Secure-Präfix; das Salz ist der Cookie-Name: beide setzen, der Server nimmt das passende
  for (const name of ["authjs.session-token", "__Secure-authjs.session-token"]) {
    const wert = await encode({ token: { email, name: `Spieler ${key}`, sub: id }, secret, salt: name, maxAge: 3600 });
    await context.addCookies([{ name, value: wert, domain: "127.0.0.1", path: "/", httpOnly: true, sameSite: "Lax", secure: name.startsWith("__Secure-") }]);
  }
}

async function drosseln(page: Page, bedingung: string) {
  if (bedingung === "normal") return;
  const cdp = await page.context().newCDPSession(page);
  if (bedingung === "cpu4x") await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  if (bedingung === "fast3g") await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
}

async function auswerten(page: Page, weg: string, bedingung: string) {
  const alle = await page.evaluate<Eintrag[]>(() => JSON.parse(sessionStorage.getItem("bgzeit") ?? "[]"));
  expect(alle.length, "die Messung hat Einträge geschrieben (sessionStorage verfügbar)").toBeGreaterThan(0);
  const hell = alle.map((e, i) => ({ ...e, dauer: i + 1 < alle.length ? alle[i + 1].t - e.t : 0, hell: (helligkeit(e.bg) ?? 999) >= DUNKEL })).filter((e) => e.hell);
  tabelle.push({ weg, bedingung, helle: hell.length, langsteMs: hell.reduce((m, e) => Math.max(m, e.dauer), 0), pfade: [...new Set(hell.map((e) => e.pfad))] });
}

const BEDINGUNGEN = ["normal", "cpu4x", "fast3g"];

for (const bedingung of BEDINGUNGEN) {
  for (let i = 1; i <= WIEDERHOLUNGEN; i++) {
    test(`Weg 1 Start, Anmelden, Willkommen, App (${bedingung}, Lauf ${i})`, async ({ browser }) => {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: "light" });
      await messenVorbereiten(context);
      const page = await context.newPage();
      await drosseln(page, bedingung);
      await page.goto("/");
      await expect(page.getByTestId("start-hero")).toBeVisible({ timeout: 120_000 });
      await clickReady(page.getByTestId("home-main-action"));
      await expect(page).toHaveURL(/\/anmelden/, { timeout: 120_000 });
      await anmelden(context, `flkp1-${bedingung}-${i}`, false);
      await page.goto("/willkommen");
      await expect(page).toHaveURL(/\/willkommen/, { timeout: 120_000 });
      await onboardLook(page, "1995-05-05");
      await expect(page).toHaveURL(/\/app$/, { timeout: 120_000 });
      await expect(page.getByTestId("first-steps").or(page.getByRole("heading", { level: 1 })).first()).toBeVisible({ timeout: 120_000 });
      await auswerten(page, "1 Start-Anmelden-Willkommen-App", bedingung);
    });

    test(`Weg 2 Wechsel zwischen Look-Seiten als angemeldeter Nutzer (${bedingung}, Lauf ${i})`, async ({ browser }) => {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: "light" });
      await messenVorbereiten(context);
      const page = await context.newPage();
      await anmelden(context, `flkp2-${bedingung}-${i}`, true);
      await page.goto("/app");
      await expect(page).toHaveURL(/\/app$/, { timeout: 120_000 });
      await drosseln(page, bedingung);
      for (const ziel of ["/turniere", "/matchmaking", "/app"]) {
        await clickReady(page.locator(`nav a[href="${ziel}"]:visible`).first());
        await expect(page).toHaveURL(new RegExp(`${ziel.replace("/", "\\/")}`), { timeout: 120_000 });
        await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible({ timeout: 120_000 });
      }
      await auswerten(page, "2 Wechsel Turniere-Matchmaking-App", bedingung);
    });

    test(`Weg 3 Weiterleitung /app nach /willkommen (${bedingung}, Lauf ${i})`, async ({ browser }) => {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: "light" });
      await messenVorbereiten(context);
      const page = await context.newPage();
      await anmelden(context, `flkp3-${bedingung}-${i}`, false);
      // Vorlauf wie im echten Ablauf: eine Look-Seite wurde im Tab schon besucht (setzt den Look-Hinweis); die Messung beginnt danach
      await page.goto("/");
      await expect(page.locator("[data-look]").first()).toBeVisible({ timeout: 120_000 });
      await expect.poll(() => page.evaluate(() => sessionStorage.getItem("socaz-look")), { timeout: 30_000 }).toBe("1");
      await page.evaluate(() => sessionStorage.removeItem("bgzeit"));
      await drosseln(page, bedingung);
      await page.goto("/app");
      await expect(page).toHaveURL(/\/willkommen/, { timeout: 120_000 });
      await expect(page.getByTestId("assistent")).toBeVisible({ timeout: 120_000 });
      await auswerten(page, "3 Weiterleitung /app nach /willkommen (nach Look-Besuch)", bedingung);
    });
  }
}
