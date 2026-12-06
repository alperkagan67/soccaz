import { expect, test } from "@playwright/test";
import { setupLobby } from "./flows";
import { closeContexts } from "./helpers";
import { startMatchNow } from "./helpers-db";

// Backlog 430: Kopf und „Dein Stand“ sagen dasselbe, auch wenn der Termin vorbei ist, aber nie ein Ergebnis gemeldet wurde.
test.setTimeout(120_000);
test.afterEach(async ({ browser }) => {
  await closeContexts(browser);
});

test("Lobby mit vergangenem Termin und ohne Ergebnis: Kopf 'Termin vorbei', Stand ohne Ergebnisversprechen", async ({ browser }) => {
  const { a, matchId } = await setupLobby(browser, "lph");
  await a.goto(`/lobby/${matchId}`);
  await expect(a.getByTestId("match-status")).toHaveText("Wartet auf Spieler", { timeout: 60_000 });
  await startMatchNow(matchId, 30);
  await a.goto(`/lobby/${matchId}`);
  await expect(a.getByTestId("match-status")).toHaveText("Termin vorbei", { timeout: 60_000 });
  await expect(a.getByTestId("lobby-stand")).toContainText("Der Termin ist vorbei. Ein Ergebnis liegt noch nicht vor.");
  await expect(a.getByTestId("lobby-stand")).not.toContainText("Wartet auf Spieler");
});
