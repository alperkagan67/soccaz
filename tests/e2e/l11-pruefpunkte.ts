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
    const sichtbar = (e: Element) => {
      const r = e.getBoundingClientRect();
      // 1-px-Elemente sind nur für Screenreader da (Sprunglink, versteckte Felder).
      return e.getClientRects().length > 0 && r.width > 1 && r.height > 1 && getComputedStyle(e).visibility !== "hidden";
    };
    const text = (e: Element) => (e.textContent || e.getAttribute("aria-label") || e.getAttribute("name") || e.tagName).trim().replace(/\s+/g, " ").slice(0, 40);
    const rgb = (farbe: string) => {
      const probe = document.createElement("div");
      probe.style.color = farbe;
      document.body.appendChild(probe);
      const wert = getComputedStyle(probe).color;
      probe.remove();
      return wert;
    };
    // Gefüllt = Hintergrundfarbe ist der Akzent (im Geltungsbereich des Elements) ODER der Hintergrund ist ein Akzent-Verlauf (.lk-btn-haupt).
    const istGefuellt = (e: Element) => {
      const s = getComputedStyle(e);
      const akzent = rgb(s.getPropertyValue("--accent").trim() || "#ff6a1f");
      return s.backgroundColor === akzent || (s.backgroundImage.includes("linear-gradient") && s.backgroundImage.includes(akzent));
    };
    const bedienbar = [...document.querySelectorAll("a[href], button, input:not([type='hidden']), select, textarea, summary, [role='button']")];
    const flaechen = bedienbar.filter((e) => sichtbar(e) && e.getBoundingClientRect().height >= 36 && istGefuellt(e));
    const gefuellt = flaechen.map(text);
    // Backlog 474: am Handy ist der Mittelknopf der unteren Leiste immer gefüllt. Ausgenommen wird nur dieses eine Element, nicht jeder gleichnamige Knopf.
    const haupt = flaechen.filter((e) => !(window.innerWidth < 640 && e.matches("nav.bottom-0 > ul > li > a.bg-accent"))).map(text);
    // Tippflächen: alle Bedienelemente der Seite samt Kopf und unterer Leiste. Ausgenommen: Links im Fließtext (WCAG 2.5.8, "inline");
    // bei Häkchen und Auswahlknöpfen zählt die umschließende Beschriftung.
    const imFliesstext = (e: Element) =>
      e.tagName === "A" && getComputedStyle(e).display === "inline" && [...(e.parentElement?.childNodes ?? [])].some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? "").trim().length > 1);
    const zuKlein = bedienbar
      .filter((e) => sichtbar(e) && !imFliesstext(e) && !e.closest("nextjs-portal"))
      .map((e) => (e.matches("input[type='checkbox'], input[type='radio']") ? (e.closest("label") ?? e) : e))
      .map((e) => ({ t: text(e), r: e.getBoundingClientRect() }))
      .filter((x) => x.r.height < 43.5 || x.r.width < 43.5)
      .map((x) => `${x.t}: ${Math.round(x.r.width)}x${Math.round(x.r.height)}`);
    // Kleintexte: Elemente mit eigenem Text unter 14 px.
    const kleintexte = [...document.querySelectorAll("main *")]
      .filter((e) => sichtbar(e) && [...e.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? "").trim()) && parseFloat(getComputedStyle(e).fontSize) < 14)
      .map((e) => `${text(e)}: ${getComputedStyle(e).fontSize}`);
    const grund = getComputedStyle(document.body).backgroundColor;
    const [r, g, b] = (grund.match(/\d+/g) ?? ["255", "255", "255"]).map(Number);
    return {
      gefuellt,
      haupt,
      zuKlein,
      kleintexte,
      seitlich: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      dunkel: (r + g + b) / 3 < 150,
      grund,
    };
  });
}

/**
 * Misst erst, wenn die Seite fertig ist: eine Überschrift im Hauptbereich ist sichtbar (nicht nur der Ladezustand) und zwei Messungen
 * im Abstand von 500 ms sind gleich. networkidle taugt nicht, Seiten mit Live-Verbindung werden nie still.
 */
export async function messeFertig(page: Page) {
  await expect(page.locator("main :is(h1, h2):visible").first()).toBeVisible({ timeout: 60_000 });
  let vorher = "";
  await expect
    .poll(
      async () => {
        const jetzt = JSON.stringify(await messeSeite(page));
        const gleich = jetzt === vorher;
        vorher = jetzt;
        return gleich;
      },
      { intervals: [500], timeout: 30_000 },
    )
    .toBe(true);
  return JSON.parse(vorher) as Awaited<ReturnType<typeof messeSeite>>;
}

/**
 * Bekannte Funde und begründete Ausnahmen je Seite. Jeder Fund braucht ein eigenes test.fail mit Backlog-Nummer; `ohneHauptaktion` ist für Seiten,
 * die absichtlich keine Hauptaktion haben (Begründung als Text).
 */
export type BekannteFunde = {
  dunkel?: boolean;
  ohneHauptaktion?: string;
  /** Bekannter Fund (Backlog-Nummer): die Hauptaktion fehlt. Geprüft wird weiter, dass es höchstens eine ist. */
  fehlendeHauptaktion?: string;
  /** Bekannter Fund: diese Flächen sind zu Unrecht gefüllt. Für alle übrigen gilt „genau eine“. */
  zusatzGefuellt?: RegExp;
  kleintexte?: string[] | "alle";
  zuKlein?: RegExp[];
};

// Bekannte Funde, die viele Seiten betreffen (je ein test.fail in l11-spieler.spec.ts bzw. l11-veranstalter.spec.ts).
/** Backlog 477: die Links im Kopf sind am Desktop 20 px hoch. */
export const KOPF_LINKS = /^(Offene Spiele|Livescore|Rangliste): \d+x20$/;
/** Backlog 478: die Farbfelder im Profil sind 28 px breit. */
export const FARBFELDER = /: 28x44$/;

/**
 * Die gemeinsamen Prüfpunkte als weiche Erwartungen: ein Lauf zeigt alle Funde einer Seite, nicht nur den ersten.
 * Der erste gezeichnete Frame (Hell-Dunkel-Sprung) wird hier NICHT gemessen; dafür gibt es tests/e2e/messung/look-flackern-prod.spec.ts.
 */
export async function pruefeSeite(page: Page, name: string, bekannt: BekannteFunde = {}) {
  await expect(page.locator("main").first(), `${name}: Hauptbereich`).toBeVisible({ timeout: 60_000 });
  // Der Look kommt mit dem Seitenstrom nach: kurz auf den dunklen Grund warten, erst dann messen.
  if (!bekannt.dunkel) await expect.soft.poll(async () => (await messeSeite(page)).dunkel, { message: `${name}: dunkler Grund`, timeout: 15_000 }).toBe(true);
  const m = await messeFertig(page);
  expect.soft(m.seitlich, `${name}: kein seitliches Scrollen`).toBe(false);
  const haupt = m.haupt.filter((x) => !bekannt.zusatzGefuellt?.test(x));
  if (bekannt.ohneHauptaktion) expect.soft(haupt, `${name}: keine gefüllte Fläche (${bekannt.ohneHauptaktion})`).toEqual([]);
  else if (bekannt.fehlendeHauptaktion) expect.soft(haupt.length, `${name}: höchstens eine gefüllte Hauptaktion (${bekannt.fehlendeHauptaktion}): ${haupt.join(", ")}`).toBeLessThanOrEqual(1);
  else expect.soft(haupt, `${name}: genau eine gefüllte Hauptaktion neben dem Mittelknopf`).toHaveLength(1);
  const klein = m.zuKlein.filter((x) => ![KOPF_LINKS, ...(bekannt.zuKlein ?? [])].some((r) => r.test(x)));
  expect.soft(klein, `${name}: Tippflächen mindestens 44 px`).toEqual([]);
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
