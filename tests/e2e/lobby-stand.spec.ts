import { expect, test } from "@playwright/test";
import { clickReady, setupLobby } from "./flows";
import { addParticipant, addTeamMember, closeContexts, closeTestDb, newUser, run, seedUser, teamIdByName } from "./helpers";
import { query, setPlatformSetting, userIdByEmail } from "./helpers-db";

// 013 M3 PR 5a: Lobby "Dein Stand" mit EINER Hauptaktion je Rolle (AC-30) und Hallenbetreiber namenfrei (AC-17, Backlog 216).
test.describe.configure({ mode: "serial" });
test.afterEach(async ({ browser }) => {
  await closeContexts(browser);
});
test.afterAll(async () => {
  await query("delete from venue_access where venue_id in (select id from venues where name like $1)", [`Stand-Halle %${run}`]);
  await closeTestDb();
});

// Ohne Ort ist „Spielort festlegen“ der nächste Schritt des Captains; Fälle zum Bereit-Knopf brauchen darum einen Ort
const halleSetzen = (matchId: string) => query("update matches set venue_text = 'Testhalle' where id = $1", [matchId]);

test("Ohne Spielort: Captain wird zum Spielort-Feld geführt, die Zeile widerspricht den Schritten nicht", async ({ browser }) => {
  const { a, matchId } = await setupLobby(browser, "lso");
  await a.setViewportSize({ width: 390, height: 844 });
  await a.goto(`/lobby/${matchId}`);
  const stand = a.getByTestId("lobby-stand");
  await expect(stand).toHaveAttribute("data-aktion", "spielort", { timeout: 60_000 });
  await expect(a.getByTestId("lobby-stand-text")).toHaveText("Nächster Schritt: Spielort festlegen.");
  await expect(a.locator("main .btn-primary")).toHaveCount(1);
  await expect(a.locator('[data-testid="steps"] li[aria-current="step"]')).toContainText("Halle");
  await clickReady(a.getByTestId("lobby-stand-spielort"));
  await expect(a.locator("#spielort")).toBeInViewport();
});

test("Gast: Dein Stand führt zur Anmeldung, genau eine Hauptaktion", async ({ browser }) => {
  const { matchId } = await setupLobby(browser, "lsg");
  const gast = await (await browser.newContext()).newPage();
  await gast.goto(`/lobby/${matchId}`, { timeout: 90_000 });
  const stand = gast.getByTestId("lobby-stand");
  await expect(stand).toBeVisible({ timeout: 60_000 });
  await expect(stand).toHaveAttribute("data-aktion", "anmelden");
  await expect(stand.getByRole("link", { name: "Anmelden" })).toHaveAttribute("href", /\/anmelden\?next=/);
  await expect(gast.locator("main .btn-primary")).toHaveCount(1);
});

test("Captain (schon eingeteilt): Bereit machen ist die einzige Hauptaktion, danach keine", async ({ browser }) => {
  const { a, matchId } = await setupLobby(browser, "lsc");
  await halleSetzen(matchId);
  await a.goto(`/lobby/${matchId}`);
  const stand = a.getByTestId("lobby-stand");
  await expect(stand).toHaveAttribute("data-aktion", "bereit", { timeout: 60_000 });
  await expect(a.locator("main .btn-primary")).toHaveCount(1);
  await a.locator("main .btn-primary").click();
  await expect(stand).toHaveAttribute("data-aktion", "keine", { timeout: 60_000 }); // bereit: die Letzte Bestätigung geht erst, wenn das Team komplett bereit ist
  await expect(a.locator("main .btn-primary")).toHaveCount(0);
});

test("Hallenbetreiber sieht die Teilnehmer namenfrei, Mitspieler sehen Namen", async ({ browser }) => {
  const { b, matchId } = await setupLobby(browser, "lsh");
  await b.goto(`/lobby/${matchId}`); // beide Captains sind mit der Annahme eingeteilt
  await expect(b.getByTestId("participant-name")).toHaveCount(2, { timeout: 60_000 });
  await expect(b.getByTestId("participant-name").first()).toHaveAttribute("data-sicht", "member");

  const boss = await (await browser.newContext()).newPage();
  await newUser(boss, "lsb");
  const bossId = await userIdByEmail(`lsb-${run}@test.local`);
  const [h] = await query<{ id: string }>("insert into venues (name, city, manager_user_id) values ($1, 'Essen', $2) returning id", [`Stand-Halle A ${run}`, bossId]);
  await query("insert into venue_access (venue_id, user_id, status, assigned_at) values ($1, $2, 'active', now())", [h.id, bossId]);
  await boss.goto(`/lobby/${matchId}`);
  const namen = boss.getByTestId("participant-name");
  await expect(namen).toHaveCount(2, { timeout: 60_000 });
  await expect(namen.first()).toHaveAttribute("data-sicht", "hall");
  await expect(namen.first()).toHaveText(/^Spieler \d$/);
  await expect(boss.locator("main")).not.toContainText("Spieler lsa");
  await expect(boss.locator("main")).not.toContainText("Spieler lsb");
});

/** Die Frist ist handlungsrelevant: ihr Zeitpunkt steht ohne Scrollen auf dem ersten Bildschirm (357). */
async function fristSichtbar(page: import("@playwright/test").Page) {
  const box = await page.getByTestId("lobby-frist-kurz").boundingBox();
  expect(box, "Kurzzeile der Frist ist da").not.toBeNull();
  expect(box!.y + box!.height, "Frist liegt in der ersten Ansicht (390x844)").toBeLessThanOrEqual(844);
  await expect(page.getByTestId("lobby-frist-kurz")).toContainText("Frist: Bis ");
}

// Impeccable Lauf 2 (P1-1, P1-2): Hauptaktion in der ersten Ansicht auf 390 px (im Fluss), keine Karte in der Karte, kein Überlauf, an LANGEN Namen gemessen (Seed-Namen, nicht nur Zahlen).
async function ersteAnsicht(page: import("@playwright/test").Page) {
  await page.setViewportSize({ width: 390, height: 844 });
  const primary = page.locator("main .btn-primary").first();
  await expect(primary).toBeVisible({ timeout: 60_000 });
  // Backlog 546: ohne Scrollen sichtbar UND nicht von der festen unteren Leiste verdeckt (Höhe aus dem DOM; der Mittelknopf ragt über sie hinaus, deshalb zwei Trefferpunkte)
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  const lage = await primary.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const leisten = [...document.querySelectorAll("nav")].filter((n) => getComputedStyle(n).position === "fixed" && n.getClientRects().length > 0 && n.getBoundingClientRect().bottom >= innerHeight - 1);
    // auch die Nachfahren zählen: der Mittelknopf ragt über die Oberkante der Leiste hinaus
    const teile = leisten.flatMap((n) => [n, ...n.querySelectorAll("*")]).filter((e) => e.getClientRects().length > 0 && e.getBoundingClientRect().height > 1);
    const frei = teile.length ? Math.min(...teile.map((e) => e.getBoundingClientRect().top)) : innerHeight;
    const trifft = (y: number) => el.contains(document.elementFromPoint(r.left + r.width / 2, y));
    return { leisten: leisten.length, unterkante: Math.round(r.bottom), frei: Math.round(frei), mitte: trifft(r.top + r.height / 2), unten: trifft(r.bottom - 4) };
  });
  console.log(`[546] ${JSON.stringify(lage)}`);
  expect(lage.leisten, "die untere Leiste ist da").toBe(1);
  expect(lage.unterkante, "Hauptknopf liegt über der unteren Leiste (390x844)").toBeLessThanOrEqual(lage.frei);
  expect({ mitte: lage.mitte, unten: lage.unten }, "Hauptknopf ist nicht verdeckt").toEqual({ mitte: true, unten: true });
  expect(await page.locator("main .card .card").count(), "keine Karte in der Karte").toBe(0);
  expect(await page.locator("main .card div.rounded-lg.border").count(), "kein Rahmen um Zeilen in der Karte").toBe(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "kein seitliches Scrollen").toBe(true);
}

for (const look of [false, true]) {
test(`Handy 390 mit langen Namen${look ? " (neuer Look)" : ""}: Bereit machen und Letzte Bestätigung stehen in der ersten Ansicht`, async ({ browser }) => {
  const { a, matchId, nameA, nameB } = await setupLobby(browser, look ? "lfl" : "lfx");
  // Schalter erst nach dem Anlegen (die Willkommen-Helfer bedienen den bisherigen Look) und im finally wieder aus
  await setPlatformSetting("look_start_enabled", look);
  try {
  const [teamA, teamB] = [await teamIdByName(nameA), await teamIdByName(nameB)];
  // lange Teamnamen wie in den Seed-Daten des Impeccable-Laufs (Kontrast Heim ... mit Laufnummer)
  await query("update teams set name = name || ' Sehr Langer Vereinsname Fuer Den Handytest' where id = any($1)", [[teamA, teamB]]);
  await halleSetzen(matchId);
  await a.goto(`/lobby/${matchId}`);
  await expect(a.getByTestId("lobby-stand")).toHaveAttribute("data-aktion", "bereit", { timeout: 60_000 });
  await ersteAnsicht(a);
  await fristSichtbar(a);

  // beide Teams komplett bereit (je 4): der Captain bestätigt, die Hauptaktion ist die Letzte Bestätigung und steht ebenfalls oben
  for (const [team, tag] of [[teamA, "fa"], [teamB, "fb"]] as const) {
    for (let i = 1; i <= 3; i++) {
      const id = await seedUser(`lfix${look ? "l" : ""}${tag}${i}`);
      await addTeamMember(team, id);
      await addParticipant(matchId, id, team, true);
    }
  }
  await query("update match_participants set ready_at = now() where match_id = $1 and ready_at is null", [matchId]);
  await a.reload();
  await expect(a.getByTestId("lobby-stand")).toHaveAttribute("data-aktion", "final", { timeout: 60_000 });
  await ersteAnsicht(a);
  await fristSichtbar(a);
  await expect(a.locator("main .btn-primary").first()).toContainText(/bestätigen|zusagen|Bestätigung/i);
  await expect(a.locator("[data-lobbyseite]")).toHaveCount(look ? 1 : 0);
  } finally {
    await setPlatformSetting("look_start_enabled", false);
  }
});
}
