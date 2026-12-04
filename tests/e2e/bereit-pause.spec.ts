import { expect, test } from "@playwright/test";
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
  await query("update matches set price_cents = 8000, cost_cents = 8000 where id = $1", [matchId]);
  await a.goto(`/lobby/${matchId}`);

  const knopf = a.getByRole("button", { name: "Ich bin bereit" });
  await expect(knopf).toBeDisabled();
  await expect(knopf).not.toHaveClass(/btn-primary/);
  await expect(a.getByTestId("bereit-grund")).toHaveText(LOBBY_PAUSE_KURZ); // der ganze Satz steht oben im Hinweis
  await expect(a.getByTestId("lobby-stand-text")).toHaveText("Du bist dabei, aber noch nicht bereit. Nächster Schritt: warten, bis die Bezahlung wieder läuft.");
  await expect(a.getByTestId("lobby-stand")).toHaveAttribute("data-aktion", "keine");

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
