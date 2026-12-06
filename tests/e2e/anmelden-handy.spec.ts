import { expect, test, type Page } from "@playwright/test";
import { clickReady } from "./flows";
import { run } from "./helpers";

// Erstnutzer-Test "Anmelden am Handy": Auf 390 px darf die feste untere Navigation (BottomNav) keinen Knopf und kein Feld verdecken, zu dem der Browser scrollt.
// Ursache: scroll-padding-bottom fehlte; Fokus und scrollIntoView ließen das Ziel unter der Leiste stehen (gemessen bei 390 x 667: Knopf unten 667, Leiste ab 610).
// Zweiter Teil: Neuladen auf /willkommen behält Schritt, Name und Stadt; nur das Geburtsdatum nie, und das sagt der Hinweis am Feld.
test.setTimeout(120_000);
test.use({ viewport: { width: 390, height: 667 }, isMobile: true, hasTouch: true });

const ueberlappt = (page: Page, name: RegExp) =>
  page.evaluate((src) => {
    const btn = [...document.querySelectorAll("button")].find((b) => new RegExp(src).test(b.textContent ?? ""));
    const nav = document.querySelector("nav.fixed");
    if (!btn || !nav) return { gefunden: false as const };
    const r = btn.getBoundingClientRect();
    const n = nav.getBoundingClientRect();
    const mitte = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return { gefunden: true as const, unten: Math.round(r.bottom), navOben: Math.round(n.top), getroffen: mitte === btn || btn.contains(mitte) };
  }, name.source);

test.describe("Anmelden am Handy (390 px)", () => {
  test("Anmeldeknopf: nach Fokus und scrollIntoView nicht unter der unteren Navigation, per Klick erreichbar", async ({ page }) => {
    await page.goto("/anmelden");
    const knopf = page.getByRole("button", { name: "Als Dev-Nutzer anmelden" });
    await page.evaluate(() => window.scrollTo(0, 0));
    await knopf.focus();
    const a = await ueberlappt(page, /Dev-Nutzer/);
    expect(a.gefunden && a.unten <= a.navOben && a.getroffen, JSON.stringify(a)).toBe(true);
    await page.evaluate(() => window.scrollTo(0, 0));
    await knopf.scrollIntoViewIfNeeded();
    const b = await ueberlappt(page, /Dev-Nutzer/);
    expect(b.gefunden && b.unten <= b.navOben && b.getroffen, JSON.stringify(b)).toBe(true);
    await expect(page.locator("html")).toHaveCSS("scroll-padding-bottom", /^\d+(\.\d+)?px$/);
    await page.getByLabel("E-Mail").fill(`handy-${run}@test.local`);
    await page.getByLabel("Name").fill("Handy Probe");
    await clickReady(knopf);
    await expect(page).toHaveURL(/\/willkommen/);
  });

  test("Willkommen: Neuladen fängt von vorn an (nichts im Browser-Speicher), und der Hinweis sagt es", async ({ page }) => {
    await page.goto("/anmelden");
    await page.getByLabel("E-Mail").fill(`handy2-${run}@test.local`);
    await page.getByLabel("Name").fill("Handy Zwei");
    await clickReady(page.getByRole("button", { name: "Als Dev-Nutzer anmelden" }));
    await expect(page).toHaveURL(/\/willkommen/);
    const form = page.getByTestId("assistent");
    const weiter = page.getByTestId("assistent-weiter");
    await expect(weiter).toBeEnabled({ timeout: 60_000 });
    await form.getByLabel("Stadt").selectOption("Gelsenkirchen");
    await clickReady(weiter);
    await expect(form).toHaveAttribute("data-schritt", "2"); // Alter (Paket 4c: vor „Dein Start“)
    await form.getByLabel("Geburtsdatum").fill("1995-05-05");
    await page.reload();
    // Nutzerentscheid 04.12.: nichts im Browser-Speicher, nach dem Neuladen geht es von vorn los (Schritt 1, Eingaben weg, auch das Geburtsdatum)
    await expect(weiter).toBeEnabled({ timeout: 60_000 });
    await expect(form).toHaveAttribute("data-schritt", "1");
    await expect(form.getByLabel("Stadt")).toHaveValue("");
    await form.getByLabel("Stadt").selectOption("Gelsenkirchen");
    await clickReady(weiter);
    await expect(form).toHaveAttribute("data-schritt", "2");
    await expect(form.getByLabel("Geburtsdatum")).toHaveValue("");
    await expect(form).toContainText("Lädst du die Seite neu, fängst du von vorn an");
    await clickReady(weiter); // ohne Datum: Fehler am Feld statt stillem Weiterspringen
    await expect(form).toHaveAttribute("data-schritt", "2");
    await clickReady(form.getByRole("button", { name: /Zurück/ }));
    await expect(form.getByLabel("Stadt")).toHaveValue("Gelsenkirchen"); // innerhalb der Sitzung der Seite bleibt die Eingabe beim Zurückgehen
  });
});
