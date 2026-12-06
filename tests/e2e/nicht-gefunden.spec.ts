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

// Seite „Spiel nicht gefunden“: Satz, Hauptlink wie die untere Leiste (Spiel suchen bzw. im Turnier-Betrieb die Turniere), Startseite nur nebenbei.
async function spielWege(page: Page, pfad: string) {
  const main = page.getByRole("main");
  await expect(main.getByText("Den Link gibt es nicht oder nicht mehr, oder das Spiel ist privat. Frag den Veranstalter nach einem neuen Link."), pfad).toBeVisible();
  await expect(main.getByRole("link", { name: /^(Spiel suchen|Zu den Turnieren)$/ }), pfad).toHaveClass(/btn-primary/, { timeout: 60_000 });
  await expect(main.getByRole("link", { name: "Zur Startseite" }), pfad).not.toHaveClass(/btn/);
}

async function istNichtGefunden(page: Page, pfad: string, titel: string) {
  await page.goto(pfad);
  const spiel = pfad.startsWith("/spiele/");
  await expect(page.getByRole("heading", { name: spiel ? "Spiel nicht gefunden" : "Seite nicht gefunden" }), pfad).toBeVisible({ timeout: 60_000 });
  if (spiel) await spielWege(page, pfad);
  await expect(page, pfad).toHaveTitle(titel);
  await expect.poll(() => page.locator('meta[name="robots"][content*="noindex"]').count(), { message: `${pfad}: noindex` }).toBeGreaterThan(0);
}

test("Unbekannte Adressen: Titel sagt „nicht gefunden“, Seite ist noindex", async ({ browser }) => {
  const page = await (await browser.newContext()).newPage();
  for (const [pfad, titel] of ROUTEN) await istNichtGefunden(page, pfad, titel);
  await page.goto(`/spiele/${UNBEKANNT}`); // ohne Anmeldung kein „Meine Spiele“
  await spielWege(page, "anonym");
  await expect(page.getByRole("main").getByRole("link", { name: "Meine Spiele" })).toHaveCount(0);
});

test("Ein verborgenes Spiel verrät sich auch im Titel nicht; wer es sehen darf, bekommt „Spiel“", async ({ browser }) => {
  const { a, matchId } = await setupLobby(browser, "ng");
  await query("update matches set visibility = 'private' where id = $1", [matchId]);
  const anon = await (await browser.newContext()).newPage();
  await istNichtGefunden(anon, `/spiele/${matchId}`, "Spiel nicht gefunden · Socaz");
  const fremd = await (await browser.newContext()).newPage(); // angemeldet, aber ohne Zugriff auf dieses Spiel
  await newUser(fremd, "ngf");
  await istNichtGefunden(fremd, `/spiele/${matchId}`, "Spiel nicht gefunden · Socaz");
  // angemeldet zusätzlich „Meine Spiele“; privat und erfunden sehen gleich aus
  await expect(fremd.getByRole("main").getByRole("link", { name: "Meine Spiele" })).toHaveAttribute("href", "/app");
  const privat = await fremd.getByRole("main").innerText();
  await istNichtGefunden(fremd, `/spiele/${UNBEKANNT}`, "Spiel nicht gefunden · Socaz");
  await expect(fremd.getByRole("main").getByRole("link", { name: "Meine Spiele" })).toBeVisible();
  expect(await fremd.getByRole("main").innerText()).toBe(privat);
  await a.goto(`/spiele/${matchId}`);
  await expect(a).toHaveTitle("Spiel · Socaz", { timeout: 60_000 });
});
