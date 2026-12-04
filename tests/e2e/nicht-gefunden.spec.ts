import { expect, test, type Page } from "@playwright/test";
import { setupLobby } from "./flows";
import { closeContexts, closeTestDb, newUser } from "./helpers";
import { query } from "./helpers-db";

// Backlog 529 (Entscheid A): unbekannte Kennungen antworten wegen Streaming mit 200 ("weiches 404"). Geprüft wird, was zählt:
// Seitentitel und noindex. Lobby, Spielsuche, offene Lobby und Profitag folgen als Teil 2.
test.setTimeout(150_000);
test.afterEach(async ({ browser }) => {
  await closeContexts(browser);
});
test.afterAll(async () => {
  await closeTestDb();
});

const UNBEKANNT = "00000000-0000-4000-8000-000000000000";
const ROUTEN: [string, string][] = [
  [`/hallen/${UNBEKANNT}`, "Halle nicht gefunden · Socaz"],
  [`/ligen/${UNBEKANNT}`, "Liga nicht gefunden · Socaz"],
  ["/teams/gibt-es-nicht", "Team nicht gefunden · Socaz"],
  [`/spiele/${UNBEKANNT}`, "Spiel nicht gefunden · Socaz"],
  ["/spiele/keine-kennung", "Spiel nicht gefunden · Socaz"],
  ["/gibt-es-nicht", "Seite nicht gefunden · Socaz"],
];

async function istNichtGefunden(page: Page, pfad: string, titel: string) {
  await page.goto(pfad);
  await expect(page.getByRole("heading", { name: "Seite nicht gefunden" }), pfad).toBeVisible({ timeout: 60_000 });
  await expect(page, pfad).toHaveTitle(titel);
  await expect.poll(() => page.locator('meta[name="robots"][content*="noindex"]').count(), { message: `${pfad}: noindex` }).toBeGreaterThan(0);
}

test("Unbekannte Adressen: Titel sagt „nicht gefunden“, Seite ist noindex", async ({ browser }) => {
  const page = await (await browser.newContext()).newPage();
  for (const [pfad, titel] of ROUTEN) await istNichtGefunden(page, pfad, titel);
});

test("Ein verborgenes Spiel verrät sich auch im Titel nicht; wer es sehen darf, bekommt „Spiel“", async ({ browser }) => {
  const { a, matchId } = await setupLobby(browser, "ng");
  await query("update matches set visibility = 'private' where id = $1", [matchId]);
  const anon = await (await browser.newContext()).newPage();
  await istNichtGefunden(anon, `/spiele/${matchId}`, "Spiel nicht gefunden · Socaz");
  const fremd = await (await browser.newContext()).newPage(); // angemeldet, aber ohne Zugriff auf dieses Spiel
  await newUser(fremd, "ngf");
  await istNichtGefunden(fremd, `/spiele/${matchId}`, "Spiel nicht gefunden · Socaz");
  await a.goto(`/spiele/${matchId}`);
  await expect(a).toHaveTitle("Spiel · Socaz", { timeout: 60_000 });
});
