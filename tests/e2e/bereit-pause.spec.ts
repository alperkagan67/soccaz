import { expect, test, type Locator, type Page } from "@playwright/test";
import { LOBBY_PAUSE_KURZ } from "../../src/lib/lobby-pause";
import { setupLobby } from "./flows";
import { closeContexts, closeTestDb } from "./helpers";
import { query, setPlatformSetting } from "./helpers-db";

// Backlog 363: während der Pause der Kartenzahlung (Zahlungen AN, Kartenschalter AUS) ist „Ich bin bereit“ gesperrt und nennt den Grund; ein kostenloses Spiel bleibt frei.
test.describe.configure({ mode: "serial" });
test.afterEach(async ({ browser }) => {
  await setPlatformSetting("payments_enabled", false);
  await setPlatformSetting("card_payments_enabled", false);
  await closeContexts(browser);
});
test.afterAll(async () => {
  await setPlatformSetting("payments_enabled", false);
  await closeTestDb();
});

test("Pause: Bereit gesperrt mit Grund und ohne Hauptaktion; bei Preis 0 wieder bedienbar", async ({ browser }) => {
  const { a, matchId } = await setupLobby(browser, "bp");
  await setPlatformSetting("card_payments_enabled", false);
  await setPlatformSetting("payments_enabled", true);
  await query("update matches set price_cents = 8000, cost_cents = 8000, venue_text = 'E2E Pausenhalle' where id = $1", [matchId]);
  await a.goto(`/lobby/${matchId}`);

  const knopf = a.getByRole("button", { name: "Ich bin bereit" });
  await expect(knopf).toBeDisabled();
  await expect(knopf).not.toHaveClass(/btn-primary/);
  await expect(a.getByTestId("bereit-grund")).toHaveText(LOBBY_PAUSE_KURZ); // der ganze Satz steht oben im Hinweis
  await expect(a.getByTestId("lobby-stand-text")).toHaveText("Du bist dabei, aber noch nicht bereit. Nächster Schritt: warten, bis die Bezahlung wieder läuft.");
  await expect(a.getByTestId("lobby-stand")).toHaveAttribute("data-aktion", "keine");
  const bestaetigen = a.getByTestId("final-confirm").getByRole("button", { name: /(Preis|Spiel) bestätigen/ });
  await expect(bestaetigen).toBeDisabled();
  await pruefeGesperrt(a, [["Bereit (Pause)", knopf], ["Bestätigung des Captains (Pause)", bestaetigen]]);

  await query("update matches set price_cents = 0, cost_cents = 0 where id = $1", [matchId]);
  await a.goto(`/lobby/${matchId}`);
  await expect(a.getByRole("button", { name: "Ich bin bereit" })).toBeEnabled();
  await expect(a.getByTestId("bereit-grund")).toHaveCount(0);

  // Kartenmodell, Preis 0, ohne Karte: der Server verlangt keine, also nennt „Dein Stand“ nicht „Karte hinterlegen“
  await setPlatformSetting("card_payments_enabled", true);
  await a.goto(`/lobby/${matchId}`);
  await expect(a.getByRole("button", { name: "Ich bin bereit" })).toBeEnabled();
  await expect(a.getByTestId("lobby-stand")).toHaveAttribute("data-aktion", "bereit");
  await expect(a.getByTestId("lobby-stand-text")).not.toContainText("Karte hinterlegen");
});

/** Kontrast Schrift gegen den ersten deckenden Grund dahinter; die Farben rechnet der Browser über ein Canvas in sRGB um. */
const kontrast = (knopf: Locator) =>
  knopf.evaluate((el) => {
    const flaeche = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
    const rgba = (farbe: string) => {
      flaeche.clearRect(0, 0, 1, 1);
      flaeche.fillStyle = farbe;
      flaeche.fillRect(0, 0, 1, 1);
      return [...flaeche.getImageData(0, 0, 1, 1).data];
    };
    const hell = (c: number[]) => {
      const [r, g, b] = c.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    let grund = [0, 0, 0, 0];
    for (let n: Element | null = el; n && grund[3] < 255; n = n.parentElement) grund = rgba(getComputedStyle(n).backgroundColor);
    const stil = getComputedStyle(el);
    let dahinter = [0, 0, 0, 0]; // bei Deckkraft unter 1 mischt sich der ganze Knopf mit dem Grund hinter ihm
    for (let n: Element | null = el.parentElement; n && dahinter[3] < 255; n = n.parentElement) dahinter = rgba(getComputedStyle(n).backgroundColor);
    const a = Number(stil.opacity);
    const gemischt = (c: number[]) => [0, 1, 2].map((i) => c[i] * a + dahinter[i] * (1 - a));
    const [x, y] = [hell(gemischt(rgba(stil.color))), hell(gemischt(grund))].sort((p, q) => q - p);
    return { wert: (x + 0.05) / (y + 0.05), deckkraft: stil.opacity, zeiger: stil.cursor, rand: stil.borderTopStyle };
  });

/** Gesperrte Knöpfe in beiden Farbschemata: Schrift mindestens 4,5:1 und sichtbar gesperrt (nicht nur blasser). */
async function pruefeGesperrt(page: Page, knoepfe: [string, Locator][]) {
  for (const farbschema of ["dark", "light"] as const) {
    await page.emulateMedia({ colorScheme: farbschema });
    for (const [name, knopf] of knoepfe) {
      await expect.poll(async () => (await kontrast(knopf)).wert, `${name} ${farbschema}: Kontrast`).toBeGreaterThanOrEqual(4.5);
      const k = await kontrast(knopf);
      console.log(`Kontrast ${name} ${farbschema}: ${k.wert.toFixed(2)}`);
      expect(k, `${name} ${farbschema}`).toMatchObject({ deckkraft: "1", zeiger: "not-allowed", rand: "dashed" });
    }
  }
}

test("Karte fehlt: Grund am Knopf, gesperrte Knöpfe sehen gesperrt aus und bleiben lesbar; in der Pause der Rücknahme-Hinweis", async ({ browser }) => {
  const { a, matchId } = await setupLobby(browser, "bk");
  await setPlatformSetting("payments_enabled", true);
  await setPlatformSetting("card_payments_enabled", true);
  await query("update matches set price_cents = 8000, cost_cents = 8000, venue_text = 'E2E Pausenhalle' where id = $1", [matchId]);
  await a.goto(`/lobby/${matchId}`);

  const bereit = a.getByRole("button", { name: /^Ich bin bereit/ });
  await expect(bereit).toBeDisabled();
  await expect(a.getByTestId("bereit-grund")).toHaveText("Erst Karte hinterlegen, siehe oben.");
  await expect(bereit).toHaveAttribute("aria-describedby", "bereit-grund");
  const karte = a.getByTestId("card-fake"); // ohne Häkchen
  await expect(karte).toBeDisabled();
  await pruefeGesperrt(a, [["Bereit (Karte fehlt)", bereit], ["Testkarte", karte]]);

  await query("update match_participants set ready_at = now() where match_id = $1", [matchId]);
  await setPlatformSetting("card_payments_enabled", false); // Pause
  await a.goto(`/lobby/${matchId}`);
  await expect(a.getByRole("button", { name: "Nicht mehr bereit" })).toBeEnabled();
  await expect(a.getByTestId("ruecknahme-hinweis")).toHaveText("Wenn du zurücknimmst, kannst du erst wieder bereit werden, wenn die Bezahlung wieder läuft.");
  await expect(a.getByText("Bereit und bezahlt", { exact: true })).toHaveCount(0); // Teilnehmerstatus: nichts abgebucht
});
