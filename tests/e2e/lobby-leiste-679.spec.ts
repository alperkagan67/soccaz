import { expect, test, type Page } from "@playwright/test";
import { setupLobby } from "./flows";
import { closeContexts, closeTestDb } from "./helpers";
import { setPlatformSetting } from "./helpers-db";

// Backlog 679 (nach #734): die feste Lobby-Aktionsleiste sitzt auf der gemessenen Navigation (--bottomnav-h), auch wenn die Beschriftungen umbrechen (Navigation bis 86 px hoch).
// Geprüft bei 360 und 390 px, Deutsch und Englisch (längere Wörter), Look AUS und AN: Unterkante der Leiste <= Oberkante der Navigation (samt Mittelknopf), und das letzte Element der Seite lässt sich über die Leiste scrollen.
test.describe.configure({ mode: "serial" });
test.afterEach(async ({ browser }) => {
  await closeContexts(browser);
});
test.afterAll(async () => {
  await setPlatformSetting("look_start_enabled", false);
  await closeTestDb();
});

const GROESSEN = [{ width: 360, height: 740 }, { width: 390, height: 844 }];

/** Lage der Leiste und der Navigation am aktuellen Scrollstand (null, wenn die Leiste gerade nicht zu sehen ist). */
const messen = (page: Page) =>
  page.evaluate(() => {
    const leiste = document.querySelector("[data-lobby-leiste]");
    if (!leiste || leiste.getClientRects().length === 0) return null;
    const navi = [...document.querySelectorAll("nav")].filter((n) => getComputedStyle(n).position === "fixed" && n.getClientRects().length > 0 && n.getBoundingClientRect().bottom >= innerHeight - 1 && !n.hasAttribute("data-lobby-leiste"));
    const teile = navi.flatMap((n) => [n, ...n.querySelectorAll("*")]).filter((e) => e.getClientRects().length > 0 && e.getBoundingClientRect().height > 1);
    const naviOben = Math.min(innerHeight, ...teile.map((e) => e.getBoundingClientRect().top));
    const l = leiste.getBoundingClientRect();
    // letztes sichtbares Element im Fluss: Link oder Text der Fußzeile (Look: .lk-fuss)
    const fuss = document.querySelector("[data-look-fuss]:not([style*=\"display: none\"]), body > footer, footer");
    const letzte = fuss ? [...fuss.querySelectorAll("a, p, span, button")].filter((e) => e.getClientRects().length > 0).pop() : null;
    return { leisteUnten: l.bottom, leisteOben: l.top, naviOben, letzteUnten: letzte ? letzte.getBoundingClientRect().bottom : null, navHoehe: innerHeight - naviOben };
  });

test("Lobby-Leiste liegt über der Navigation und das Seitenende bleibt über ihr erreichbar (360/390 px, DE/EN, Look AUS/AN)", async ({ browser, baseURL }) => {
  test.setTimeout(300_000);
  const { a, matchId } = await setupLobby(browser, "ll679");
  const gesehen: string[] = [];
  try {
    for (const look of [false, true]) {
      await setPlatformSetting("look_start_enabled", look);
      for (const sprache of ["de", "en"]) {
        await a.context().addCookies([{ name: "socaz_locale", value: sprache, url: baseURL! }]);
        for (const groesse of GROESSEN) {
          const fall = `${groesse.width}px ${sprache} Look ${look ? "AN" : "AUS"}`;
          await a.setViewportSize(groesse);
          await a.goto(`/lobby/${matchId}`, { timeout: 90_000 });
          await expect(a.getByTestId("lobby-leiste-marke")).toHaveAttribute("data-hauptknoepfe", "1", { timeout: 60_000 });
          for (const stelle of ["oben", "unten"] as const) {
            await a.evaluate((s) => window.scrollTo(0, s === "oben" ? 0 : document.documentElement.scrollHeight), stelle);
            // die Leiste blendet sich je nach Lage des echten Knopfes ein oder aus: kurz warten, dann messen
            await expect.poll(async () => (await messen(a)) !== null || stelle === "oben", { message: `${fall}: Leiste sichtbar (${stelle})`, timeout: 10_000 }).toBe(true);
            const m = await messen(a);
            if (!m) continue;
            gesehen.push(fall);
            expect(m.leisteUnten, `${fall} (${stelle}): Unterkante der Leiste <= Oberkante der Navigation (Navigation ${m.navHoehe} px hoch)`).toBeLessThanOrEqual(m.naviOben + 1);
            if (stelle === "unten" && m.letzteUnten !== null) expect(m.letzteUnten, `${fall}: letztes Element der Seite über der Leiste`).toBeLessThanOrEqual(m.leisteOben + 1);
          }
        }
      }
    }
    expect(gesehen.length, "die Leiste war in mindestens der Hälfte der Lagen sichtbar").toBeGreaterThanOrEqual(8);
  } finally {
    await setPlatformSetting("look_start_enabled", false);
  }
});
