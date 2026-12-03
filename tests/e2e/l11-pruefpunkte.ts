import { expect, type Page } from "@playwright/test";

// L11 Abnahme: gemeinsame Prüfpunkte je Seite mit eingeschaltetem Look (docs/design/look-erstnutzer-plan.md, „Gemeinsame Prüfpunkte“).
// Ersetzt NICHT den Erstnutzer-Test durch einen frischen Prüfer: hier steht nur, was eine Maschine messen kann.
// Der Look-Schalter ist global (lookAn() liest nur die Einstellung): jede Spec setzt ihn in beforeAll und setzt ihn in afterAll zurück.

export const L11_FENSTER = [
  { name: "handy", width: 390, height: 844 },
  { name: "desktop", width: 1280, height: 800 },
] as const;

/**
 * Sammelt Konsolenfehler und -warnungen, Seitenfehler und Antworten ab HTTP 400. Vor dem ersten goto aufrufen; `liste()` gibt die Funde zurück.
 * `erlaubt`: Muster für bekannte, gewollte Meldungen (jede Ausnahme in der Spec begründen).
 */
export function sammleFehler(page: Page, erlaubt: RegExp[] = []) {
  const funde: string[] = [];
  const merke = (text: string) => {
    if (!erlaubt.some((m) => m.test(text))) funde.push(text);
  };
  page.on("console", (m) => {
    if (m.type() === "error" || m.type() === "warning") merke(`console.${m.type()}: ${m.text().slice(0, 300)}`);
  });
  page.on("pageerror", (e) => merke(`pageerror: ${e.message.slice(0, 300)}`));
  page.on("response", (r) => {
    if (r.status() >= 400) merke(`HTTP ${r.status()} ${new URL(r.url()).pathname}`);
  });
  return { liste: () => [...funde] };
}

/** Gegenprobe: beweist, dass der Sammler wirklich mithört (sonst wäre eine leere Liste wertlos). */
export async function sammlerGegenprobe(page: Page) {
  const probe = sammleFehler(page);
  await page.evaluate(() => console.error("l11-gegenprobe"));
  await expect.poll(() => probe.liste().some((f) => f.includes("l11-gegenprobe"))).toBe(true);
}

/** Messwerte der sichtbaren Seite. Reine Messung; die Erwartungen stehen in pruefeSeite. */
export async function messeSeite(page: Page) {
  return page.evaluate(() => {
    const sichtbar = (e: Element) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== "hidden";
    const probe = document.createElement("div");
    probe.style.background = "var(--accent)";
    document.body.appendChild(probe);
    const akzent = getComputedStyle(probe).backgroundColor;
    probe.remove();
    const text = (e: Element) => (e.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 40);
    const gefuellt = [...document.querySelectorAll("button, a, [role='button']")]
      .filter((e) => sichtbar(e) && getComputedStyle(e).backgroundColor === akzent && e.getBoundingClientRect().height >= 36)
      .map(text);
    // Tippflächen: nur Bedienflächen des Looks im Hauptbereich (Links im Fließtext sind ausgenommen).
    const zuKlein = [...document.querySelectorAll("main .lk-btn, main .lk-textlink, main .lk-link, main .lk-zeile, main .lk-kachel")]
      .filter(sichtbar)
      .map((e) => ({ t: text(e), r: e.getBoundingClientRect() }))
      .filter((x) => x.r.height < 43.5 || x.r.width < 43.5)
      .map((x) => `${x.t}: ${Math.round(x.r.width)}x${Math.round(x.r.height)}`);
    // Kleintexte: Elemente mit eigenem Text unter 14 px.
    const kleintexte = [...document.querySelectorAll("main *")]
      .filter((e) => sichtbar(e) && [...e.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? "").trim()) && parseFloat(getComputedStyle(e).fontSize) < 14)
      .map((e) => `${text(e)}: ${getComputedStyle(e).fontSize}`);
    const [r, g, b] = (getComputedStyle(document.body).backgroundColor.match(/\d+/g) ?? ["255", "255", "255"]).map(Number);
    return {
      gefuellt,
      zuKlein,
      kleintexte,
      seitlich: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      dunkel: (r + g + b) / 3 < 150,
      grund: getComputedStyle(document.body).backgroundColor,
    };
  });
}

/** Die gemeinsamen Prüfpunkte als weiche Erwartungen: ein Lauf zeigt alle Funde einer Seite, nicht nur den ersten. */
export type BekannteFunde = { dunkel?: boolean; gefuellt?: boolean; kleintexte?: string[] | "alle" };

export async function pruefeSeite(page: Page, name: string, bekannt: BekannteFunde = {}) {
  await expect(page.locator("main").first(), `${name}: Hauptbereich`).toBeVisible({ timeout: 60_000 });
  // Der Look kommt mit dem Seitenstrom nach: kurz auf den dunklen Grund warten, erst dann messen.
  if (!bekannt.dunkel) await expect.soft.poll(async () => (await messeSeite(page)).dunkel, { message: `${name}: dunkler Grund`, timeout: 15_000 }).toBe(true);
  const m = await messeSeite(page);
  if (!m.dunkel && !bekannt.dunkel) console.log(`${name}: Hintergrund ${m.grund}`);
  expect.soft(m.seitlich, `${name}: kein seitliches Scrollen`).toBe(false);
  if (!bekannt.gefuellt) expect.soft(m.gefuellt.length, `${name}: höchstens eine gefüllte Hauptaktion (${m.gefuellt.join(" | ")})`).toBeLessThanOrEqual(1);
  expect.soft(m.zuKlein, `${name}: Tippflächen mindestens 44 px`).toEqual([]);
  // Bekannte Funde stehen je in einem eigenen test.fail mit Backlog-Verweis und werden hier ausgenommen.
  const ausgenommen = bekannt.kleintexte;
  if (ausgenommen !== "alle") expect.soft(m.kleintexte.filter((k) => !ausgenommen?.includes(k)), `${name}: Text mindestens 14 px`).toEqual([]);
}

/** Zählt die Aktionen eines geskripteten Wegs (Klick, Eingabe, Auswahl je 1) gegen die Höchstzahl aus docs/ux/erstnutzer-ziele.md. */
export function aktionsZaehler(ziel: string, hoechstens: number) {
  const schritte: string[] = [];
  return {
    async tu(beschreibung: string, aktion: () => Promise<unknown>) {
      await aktion();
      schritte.push(beschreibung);
    },
    pruefe() {
      expect(schritte.length, `${ziel}: höchstens ${hoechstens} Aktionen (${schritte.join(" > ")})`).toBeLessThanOrEqual(hoechstens);
    },
  };
}
