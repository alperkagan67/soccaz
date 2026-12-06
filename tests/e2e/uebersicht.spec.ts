import { expect, test } from "@playwright/test";
import { LOBBY_PAUSE_KURZ } from "../../src/lib/lobby-pause";
import { clickWhenReady, setupLobby, clickReady } from "./flows";
import { addParticipant, addTeamMember, closeContexts, closeTestDb, run, seedUser, teamIdByName } from "./helpers";
import { query, setPlatformSetting } from "./helpers-db";

test.setTimeout(150_000);

test.afterEach(async ({ browser }) => {
  await closeContexts(browser);
});
test.afterAll(async () => {
  await setPlatformSetting("emergency_phone", ""); // Testnummer nicht in der Datenbank lassen
  await closeTestDb();
});

test("Letzte Bestätigung beider Captains öffnet die Spielübersicht mit Ort, Navigation, Notfallnummer und Clips", async ({ browser }) => {
  await setPlatformSetting("emergency_phone", "+49 201 1234567");
  const { a, b, matchId, nameA, nameB } = await setupLobby(browser, "ue");
  const teamA = await teamIdByName(nameA);
  const teamB = await teamIdByName(nameB);
  await query("update matches set venue_text = 'E2E Testhalle' where id = $1", [matchId]); // 569: ohne Spielort keine Bestätigung
  for (const [team, tag] of [[teamA, "ha"], [teamB, "ga"]] as const) {
    for (let i = 1; i <= 3; i++) {
      const id = await seedUser(`ue${tag}${i}`);
      await addTeamMember(team, id);
      await addParticipant(matchId, id, team, true);
    }
  }
  a.on("dialog", (d) => void d.accept());
  b.on("dialog", (d) => void d.accept());
  await a.reload();
  await b.reload();

  // beide Captains sind noch nicht bereit: die Bestätigung ist nicht möglich
  await expect(a.getByTestId("final-confirm")).toContainText("Captain hat noch nicht bestätigt");
  await expect(a.getByTestId("final-confirm")).toContainText("Noch nicht möglich");
  await expect(a.getByTestId("final-confirm").getByRole("button", { name: /(Preis|Spiel) bestätigen/ })).toBeDisabled(); // Backlog 357: nicht anklickbar, nicht nur beschriftet
  await clickWhenReady(a, "Ich bin bereit");
  await clickWhenReady(b, "Ich bin bereit");

  // getrennt sichtbar: erst A, dann B
  await a.reload();
  await clickWhenReady(a, /(Preis|Spiel) bestätigen/);
  await expect(a.getByTestId("final-team").filter({ hasText: nameA })).toHaveAttribute("data-confirmed", "true");
  await expect(a.getByTestId("final-team").filter({ hasText: nameB })).toHaveAttribute("data-confirmed", "false");
  await b.reload();
  await expect(b.getByTestId("final-team").filter({ hasText: nameA })).toHaveAttribute("data-confirmed", "true");
  await b.getByRole("button", { name: /(Preis|Spiel) bestätigen/ }).click();

  // beide landen in der Übersicht
  await expect(b).toHaveURL(new RegExp(`/lobby/${matchId}/uebersicht`), { timeout: 30_000 });
  await a.goto(`/lobby/${matchId}`);
  await expect(a).toHaveURL(new RegExp(`/lobby/${matchId}/uebersicht`));
  await expect(a.getByRole("heading", { name: `${nameA} gegen ${nameB}` })).toBeVisible();
  await expect(a.getByTestId("game-number")).toContainText("Spiel #");
  expect(await a.getByTestId("overview-player").count()).toBe(8);
  await expect(a.getByTestId("overview-time")).toContainText("Uhr");
  await expect(a.getByTestId("emergency-phone")).toContainText("+49 201 1234567");
  await expect(a.getByTestId("emergency-phone")).toHaveAttribute("href", "tel:+492011234567");
  await expect(a.getByTestId("clips")).toContainText("Noch keine Clips");
  await expect(a.getByTestId("kickoff-countdown")).toContainText("Anstoß in"); // Countdown bis zum Anstoß
  await a.goto(`/spiele/${matchId}`);
  await expect(a.getByTestId("kickoff-countdown")).toContainText("Sek");
  await a.goto(`/lobby/${matchId}/uebersicht`);

  // nach dem Anstoß können Spieler Clips einstellen
  await query("update matches set starts_at = now() - interval '2 hours' where id = $1", [matchId]);
  await a.reload();
  await a.getByLabel("Titel").fill(`Tor des Spiels ${run}`);
  await a.getByLabel(/Link \(YouTube/).fill("https://youtu.be/abc123");
  await clickWhenReady(a, "Clip veröffentlichen");
  await expect(a.getByTestId("clip").filter({ hasText: `Tor des Spiels ${run}` })).toBeVisible();
  await expect(a.getByTestId("clip").first().getByRole("link")).toHaveAttribute("href", "https://youtu.be/abc123");
  await b.reload();
  await expect(b.getByTestId("clip").filter({ hasText: `Tor des Spiels ${run}` })).toBeVisible();
  await expect(b.getByTestId("clip").first().getByRole("button", { name: "Löschen" })).toHaveCount(0); // nur der Autor löscht

  // Spieluhr läuft nach dem Anstoß (hier 2 Stunden her: Nachspielzeit)
  await expect(a.getByTestId("match-clock")).toContainText("60'+");

  // Ergebnis: Captain A trägt per Pop-up 1 : 0 mit Torschütze ein, Captain B bestätigt
  await a.getByTestId("open-score").click();
  const dialog = a.getByTestId("score-dialog");
  await expect(dialog).toBeVisible();
  await clickReady(dialog.getByRole("button", { name: `+ Tor ${nameA}` }));
  await expect(dialog.getByTestId("score-preview")).toContainText("1 : 0");
  await dialog.getByLabel("Torschütze").selectOption({ label: "Spieler ueha1" });
  await dialog.getByLabel("Spielminute").fill("17");
  await dialog.getByRole("button", { name: "Ergebnis melden" }).click();
  await expect(a.getByTestId("reported-score")).toContainText("1 : 0", { timeout: 15_000 });
  await expect(a.getByTestId("waiting-confirm")).toBeVisible();
  await b.reload();
  await expect(b.getByTestId("reported-score")).toContainText("1 : 0");
  await expect(b.getByTestId("open-score")).toHaveCount(0);
  await b.getByRole("button", { name: "Bestätigen" }).click();
  await expect(b.getByTestId("final-score")).toContainText("1 : 0", { timeout: 15_000 });
  await a.reload();
  await expect(a.getByTestId("final-score")).toContainText("1 : 0");
  await expect(a.getByText("Beide Captains haben das Ergebnis bestätigt.")).toBeVisible();
  expect((await query<{ minute: number }>("select minute from match_events where match_id = $1", [matchId]))[0].minute).toBe(17);
});

test("Bezahlung pausiert (Zahlungen AN, Kartenzahlung AUS, Spiel mit Preis): „Spiel bestätigen“ ist gesperrt und nennt die Bezahlung", async ({ browser }) => {
  const { a, matchId } = await setupLobby(browser, "uep");
  await query("update matches set price_cents = 8000, cost_cents = 8000, venue_text = 'E2E Pausenhalle' where id = $1", [matchId]);
  await setPlatformSetting("card_payments_enabled", false);
  await setPlatformSetting("payments_enabled", true);
  try {
    await a.reload();
    const feld = a.getByTestId("final-confirm");
    await expect(feld.getByRole("button", { name: /(Preis|Spiel) bestätigen/ })).toBeDisabled({ timeout: 60_000 });
    await expect(feld).toContainText(LOBBY_PAUSE_KURZ);
    await expect(a.getByTestId("lobby-pause-hinweis")).toBeVisible(); // der ganze Satz steht oben
    await expect(a.getByRole("button", { name: "Ich bin bereit" })).toBeDisabled(); // der Server wiese ab
    await expect(a.getByTestId("bereit-grund")).toHaveText(LOBBY_PAUSE_KURZ);
    await expect(a.getByTestId("lobby-stand-text")).toHaveText("Du bist dabei, aber noch nicht bereit. Nächster Schritt: warten, bis die Bezahlung wieder läuft.");
    await expect(feld).not.toContainText("Noch nicht möglich"); // genau ein Grund (Backlog 364)
  } finally {
    await setPlatformSetting("payments_enabled", false);
  }
});

test("Zu wenige Spieler in der Lobby: eigener Grund mit „Spieler einladen“, und die Lobby nennt die Frist", async ({ browser }) => {
  const { a, matchId } = await setupLobby(browser, "uew"); // je Team nur der Captain
  await query("update matches set venue_text = 'E2E Testhalle' where id = $1", [matchId]); // 569: ohne Spielort keine Bestätigung
  await a.reload();
  const feld = a.getByTestId("final-confirm");
  await expect(feld.getByRole("button", { name: /(Preis|Spiel) bestätigen/ })).toBeDisabled({ timeout: 60_000 });
  await expect(feld).toContainText(/Noch nicht möglich\. Erst 1 von 4 Spielern in der Lobby/);
  await expect(feld.getByTestId("final-team").first()).toContainText("0 von 4 bereit"); // eine Zählweise: nie „0 von 0“ oder „1 von 1“ neben der Sperre
  // Die Frist steht einmal (598): die Zeit in der Kurzzeile, die Bedingungen darunter ohne Wiederholung
  await expect(a.getByTestId("lobby-frist-kurz")).toHaveText(/^Frist: Bis .+ Uhr/);
  await expect(a.getByTestId("lobby-frist")).toHaveText(/^Bis dahin (müssen alle bereit sein|muss eine Halle zugesagt haben)/);
  await expect(a.locator("main").getByText("Frist: Bis ")).toHaveCount(1);
  await clickReady(feld.getByTestId("final-confirm-einladen"));
  await expect(a.locator("#spieler-einladen")).toBeInViewport();
  expect(await a.locator("#spieler-einladen").count()).toBe(1);
});
