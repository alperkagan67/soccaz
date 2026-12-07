import { expect, test, type Page } from "@playwright/test";
import { devLogin, seedUser, run } from "./helpers";
import { query } from "./helpers-db";

// M2-2b: Skip-Link, h1, Tab-Reihenfolge, Aktionsleiste und Seitenleiste auf der Showcase /dev/komponenten.
// Das Layout (Header, BottomNav) bekommt den Skip-Link erst im Einbau-Schritt; hier gilt die Reihenfolge innerhalb der Seite.

async function open(page: Page, scheme: "dark" | "light" = "dark") {
  await page.emulateMedia({ colorScheme: scheme });
  await page.goto("/dev/komponenten", { timeout: 90_000 });
  await expect(page.getByTestId("showcase")).toBeVisible({ timeout: 60_000 });
}

test.describe("Skip-Link und Überschrift", () => {
  test("h1: genau eine, mit Sprungziel", async ({ page }) => {
    await open(page);
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator("h1")).toHaveAttribute("id", "seiten-titel");
    await expect(page.locator("h1")).toHaveAttribute("tabindex", "-1");
  });

  for (const scheme of ["dark", "light"] as const) {
    test(`Skip-Link: erst unsichtbar, bei Fokus sichtbar im Bild, Enter springt auf den Inhalt (${scheme})`, async ({ page }) => {
      await open(page, scheme);
      const link = page.getByRole("link", { name: "Zum Inhalt springen" });
      const before = await link.boundingBox();
      expect(before!.width).toBeLessThanOrEqual(1);
      await link.focus();
      const box = await link.boundingBox();
      const vp = page.viewportSize()!;
      expect(box!.width).toBeGreaterThan(80);
      expect(box!.height).toBeGreaterThanOrEqual(36);
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.y).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(vp.width);
      await page.keyboard.press("Enter");
      await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe("inhalt");
      expect(new URL(page.url()).hash).toBe("#inhalt");
    });
  }

  test("Tab-Reihenfolge: Skip-Link ist das erste Ziel der Seite, danach die Hauptaktion", async ({ page }) => {
    await open(page);
    const order = await page.evaluate(() => {
      const root = document.querySelector('[data-testid="showcase"]')!;
      const sel = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';
      return [...root.querySelectorAll(sel)].slice(0, 3).map((e) => (e.getAttribute("href") ?? e.getAttribute("aria-label") ?? e.textContent ?? "").trim());
    });
    expect(order[0]).toBe("#inhalt");
    expect(order[1]).toBe("/suche");
    // und per echter Tastatur: vom Skip-Link ein Tab weiter
    await page.getByRole("link", { name: "Zum Inhalt springen" }).focus();
    await page.keyboard.press("Tab");
    await expect(page.getByTestId("page-action").getByRole("link")).toBeFocused();
  });
});

test.describe("Handy 390 px", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("Aktionsleiste: fest unten im Bild, kein horizontales Scrollen, Inhalt bleibt frei", async ({ page }) => {
    await open(page);
    const bar = page.getByTestId("page-action");
    await expect(bar).toBeVisible();
    expect(await bar.evaluate((e) => getComputedStyle(e).position)).toBe("fixed");
    const box = (await bar.boundingBox())!;
    expect(box.y).toBeGreaterThan(0);
    expect(box.y + box.height).toBeLessThanOrEqual(844);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.width).toBeGreaterThanOrEqual(389);
    const link = (await bar.getByRole("link").boundingBox())!;
    expect(link.height).toBeGreaterThanOrEqual(43.5);
    // auch nach dem Scrollen bleibt sie im Bild
    await page.mouse.wheel(0, 2000);
    const after = (await bar.boundingBox())!;
    expect(after.y + after.height).toBeLessThanOrEqual(844);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test("Seitenende bleibt frei: der letzte Inhalt liegt nach dem Scrollen über der Aktionsleiste", async ({ page }) => {
    await open(page);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const bar = (await page.getByTestId("page-action").boundingBox())!;
    const last = (await page.getByTestId("counter-value").boundingBox())!;
    expect(last.y + last.height).toBeLessThanOrEqual(bar.y + 0.5);
  });

  test("Oben entsteht keine Lücke mehr: der Stand-Block folgt direkt auf den Titel", async ({ page }) => {
    await open(page);
    const h1 = (await page.locator("h1").boundingBox())!;
    const stand = (await page.getByTestId("page-stand").boundingBox())!;
    expect(stand.y - (h1.y + h1.height)).toBeLessThan(60);
  });

  test("Seitenleiste steht unter dem Inhalt", async ({ page }) => {
    await open(page);
    const aside = (await page.getByTestId("showcase-aside").boundingBox())!;
    const header = (await page.locator("h1").boundingBox())!;
    expect(aside.y).toBeGreaterThan(header.y);
  });
});

test.describe("Desktop 1280 px", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("Aktion steht rechts im Kopf, nicht fest", async ({ page }) => {
    await open(page);
    const bar = page.getByTestId("page-action");
    expect(await bar.evaluate((e) => getComputedStyle(e).position)).not.toBe("fixed");
    const b = (await bar.boundingBox())!;
    const h1 = (await page.locator("h1").boundingBox())!;
    expect(b.x).toBeGreaterThan(h1.x + h1.width - 1);
    expect(Math.abs(b.y - h1.y)).toBeLessThan(40);
  });

  test("Seitenleiste neben dem Inhalt, Breite höchstens 1040 px", async ({ page }) => {
    await open(page);
    const aside = (await page.getByTestId("showcase-aside").boundingBox())!;
    const h1 = (await page.locator("h1").boundingBox())!;
    expect(aside.x).toBeGreaterThan(h1.x + 200);
    const shellWidth = await page.locator("[data-testid=showcase] #inhalt > div").first().evaluate((e) => e.getBoundingClientRect().width);
    expect(shellWidth).toBeLessThanOrEqual(1040.5);
  });
});

// Backlog 679: Die untere Hauptnavigation hat mindestens 14 px, ohne Umbruch der Beschriftung, ohne seitliches Scrollen, Tippfläche mindestens 44 px.
for (const [breite, sprache] of [[360, "de"], [390, "de"], [360, "en"], [390, "en"]] as const) {
  test.describe(`Untere Hauptnavigation ${breite} px ${sprache}`, () => {
    test.use({ viewport: { width: breite, height: 800 } });
    test("14 px, keine Beschriftung ragt über ihre Spalte, Tippfläche >= 44 px, kein seitliches Scrollen", async ({ page, baseURL }) => {
      await page.context().addCookies([{ name: "socaz_locale", value: sprache, url: baseURL! }]);
      await page.goto("/", { timeout: 90_000 });
      const nav = page.getByRole("navigation", { name: sprache === "en" ? "Main navigation" : "Hauptnavigation" }).last();
      await expect(nav).toBeVisible({ timeout: 60_000 });
      const links = nav.locator("a");
      if (sprache === "en") await expect(nav.getByRole("link", { name: "Tournaments" })).toHaveCount(1); // zugänglicher Name bleibt glatt, die weiche Trennstelle ist nur Darstellung
      expect(await links.count()).toBe(5);
      for (let i = 0; i < 5; i++) {
        const m = await links.nth(i).evaluate((a) => {
          const r = a.getBoundingClientRect();
          return { font: parseFloat(getComputedStyle(a).fontSize), h: r.height, ueberlauf: a.scrollWidth > a.clientWidth, text: a.textContent?.trim() };
        });
        expect(m.font, m.text ?? "").toBeGreaterThanOrEqual(14);
        expect(m.h, m.text ?? "").toBeGreaterThanOrEqual(44);
        expect(m.ueberlauf, `${m.text} läuft über`).toBe(false);
        // Beschriftung (auch zweizeilig) mittig in der Spalte: je Textzeile (Rechtecke gleicher Oberkante zusammengefasst, der erzeugte Trennstrich ist ein eigenes Rechteck) liegt der Mittelpunkt höchstens 3 px neben dem Mittelpunkt des Eintrags
        const abweichung = await links.nth(i).evaluate((a) => {
          const r = a.getBoundingClientRect();
          const bereich = document.createRange();
          const zeilen = new Map<number, { von: number; bis: number }>();
          for (const n of Array.from(a.childNodes)) {
            if (n.nodeType !== 3 || !n.textContent?.trim()) continue;
            bereich.selectNodeContents(n);
            for (const q of Array.from(bereich.getClientRects())) {
              if (q.width <= 0) continue;
              const z = zeilen.get(Math.round(q.top)) ?? { von: q.left, bis: q.right };
              zeilen.set(Math.round(q.top), { von: Math.min(z.von, q.left), bis: Math.max(z.bis, q.right) });
            }
          }
          return Math.max(0, ...Array.from(zeilen.values()).map((z) => Math.abs((z.von + z.bis) / 2 - (r.left + r.width / 2))));
        });
        expect(abweichung, `${m.text} nicht mittig`).toBeLessThanOrEqual(3);
      }
      // Lücke zwischen den Nachbarn (Textkanten, je Eintrag über alle Zeilen): DE bei 360 px mindestens 12 px, DE bei 390 px einzeilig; zugängliche Namen glatt
      const kanten = await nav.locator("a").evaluateAll((as) =>
        as.map((a) => {
          const rg = document.createRange();
          let l = Infinity;
          let r = -Infinity;
          const zeilen = new Set<number>();
          for (const n of Array.from(a.childNodes)) {
            if (n.nodeType !== 3 || !n.textContent?.trim()) continue;
            rg.selectNodeContents(n);
            for (const q of Array.from(rg.getClientRects())) if (q.width > 0) { l = Math.min(l, q.left); r = Math.max(r, q.right); zeilen.add(Math.round(q.top)); }
          }
          return { l, r, zeilen: zeilen.size };
        }),
      );
      if (sprache === "de") {
        await expect(nav.getByRole("link", { name: "Teamspiel" })).toHaveCount(1);
        await expect(nav.getByRole("link", { name: "Privatspiel" })).toHaveCount(1);
        const luecken = kanten.slice(0, -1).map((k, i) => kanten[i + 1].l - k.r);
        if (breite === 360) expect(Math.min(...luecken), `Lücken ${luecken.join(", ")}`).toBeGreaterThanOrEqual(12);
        // 390 px: die vier normalen Einträge (ohne Mittelknopf) bleiben einzeilig
        if (breite === 390) expect([0, 1, 3, 4].map((i) => kanten[i].zeilen), "DE 390 px einzeilig").toEqual([1, 1, 1, 1]);
      }
      // Icons auf einer Linie: die Oberkanten der Icons der normalen Einträge (ohne Mittelknopf) weichen höchstens 1 px voneinander ab, auch wenn Beschriftungen ein- oder zweizeilig sind
      const oben = await nav.locator("a:not(.bg-accent) svg").evaluateAll((s) => s.map((e) => e.getBoundingClientRect().top));
      expect(oben.length).toBe(4);
      expect(Math.max(...oben) - Math.min(...oben), `Icon-Oberkanten ${oben.join(", ")}`).toBeLessThanOrEqual(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    });
  });
}

// Die feste Aktionsleiste (PageHeader) und die untere Navigation überlappen sich nicht und lassen keinen Spalt: die Navigation ist je nach Umbruch 56 bis 86 px hoch.
for (const [breite, sprache] of [[360, "de"], [390, "de"], [360, "en"]] as const) {
  test.describe(`Aktionsleiste über der Navigation ${breite} px ${sprache}`, () => {
    test.use({ viewport: { width: breite, height: 800 } });
    test("liegt bündig über der unteren Navigation (angemeldet auf /app)", async ({ page, context, baseURL }) => {
      const key = `nav679${breite}${sprache}`;
      const id = await seedUser(key, "Nav Test"); // fertig eingerichtet, sonst führt /app zum Willkommen
      // mit eigenem Team, sonst zeigt /app die Einstiegsseite ohne feste Aktionsleiste
      const [team] = await query<{ id: string }>("insert into teams (name, slug, city, color, created_by) values ($1, $2, 'Essen', 'blue', $3) returning id", [`Nav Team ${key}`, `nav-team-${key}-${run}`, id]);
      await query("insert into team_members (team_id, user_id, role) values ($1, $2, 'admin')", [team.id, id]);
      await devLogin(page, `${key}-${run}@test.local`, "Nav Test");
      await expect(page).not.toHaveURL(/anmelden/, { timeout: 60_000 });
      await context.addCookies([{ name: "socaz_locale", value: sprache, url: baseURL! }]);
      await page.goto("/app", { timeout: 90_000 });
      await expect(page.locator("[data-page-action]")).toBeVisible({ timeout: 60_000 }); // die feste Leiste des PageHeader (im Look AN nutzt /app eine eigene Aktion)
      await expect(page.getByRole("navigation", { name: sprache === "en" ? "Main navigation" : "Hauptnavigation" }).last()).toBeVisible();
      const m = await page.evaluate(() => {
        const a = document.querySelector("[data-page-action]")!.getBoundingClientRect();
        const n = [...document.querySelectorAll("nav")].find((x) => getComputedStyle(x).position === "fixed")!.getBoundingClientRect();
        return { aUnten: a.bottom, nOben: n.top, nHoehe: n.height };
      });
      expect(m.aUnten, `Leiste unten ${m.aUnten} gegen Navigation oben ${m.nOben} (Höhe ${m.nHoehe})`).toBeLessThanOrEqual(m.nOben + 0.5);
      expect(m.aUnten, "kein sichtbarer Spalt").toBeGreaterThanOrEqual(m.nOben - 1.5);
      // der Mittelknopf der Navigation ragt in die Leiste, verdeckt aber nicht ihren Knopf: der Punkt unten in der Mitte des Knopfes gehört zur Aktionsleiste
      const treffer = await page.evaluate(() => {
        const knopf = document.querySelector("[data-page-action] button, [data-page-action] a")!.getBoundingClientRect();
        const el = document.elementFromPoint(knopf.left + knopf.width / 2, knopf.bottom - 2);
        return { inLeiste: Boolean(el?.closest("[data-page-action]")), tag: el?.tagName ?? "" };
      });
      expect(treffer.inLeiste, "unten mittig im Aktionsknopf liegt nichts anderes darüber (" + treffer.tag + ")").toBe(true);
      // Seitenende bleibt frei: nach dem Scrollen ans Ende liegt der letzte Fußzeilen-Link über der Aktionsleiste und der Navigation
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await page.waitForTimeout(300);
      const ende = await page.evaluate(() => {
        const links = document.querySelectorAll("footer a, footer button");
        const letzter = links[links.length - 1].getBoundingClientRect();
        const leiste = document.querySelector("[data-page-action]")!.getBoundingClientRect();
        const n = [...document.querySelectorAll("nav")].find((x) => getComputedStyle(x).position === "fixed")!.getBoundingClientRect();
        return { unten: letzter.bottom, leisteOben: leiste.top, navOben: n.top };
      });
      expect(ende.unten, `Fußzeile unten ${ende.unten} gegen Leiste oben ${ende.leisteOben}, Navigation oben ${ende.navOben}`).toBeLessThanOrEqual(Math.min(ende.leisteOben, ende.navOben) + 0.5);
    });
  });
}
