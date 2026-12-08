import { expect, test } from "@playwright/test";
import { closeContexts, createTeam, futureLocal, newUser, run, seedUser, testDb } from "./helpers";
import { acceptChallenge, clickLinkUntilUrl, clickWhenReady } from "./flows";
import { query } from "./helpers-db";

test.describe.configure({ mode: "serial" });
test.setTimeout(120_000);

test.afterEach(async ({ browser }) => {
  await closeContexts(browser);
});

async function seedTeam(key: string, name: string, strength = 3) {
  const admin = await seedUser(key);
  const { rows } = await testDb().query("insert into teams (name, slug, city, strength, created_by) values ($1, $2, 'Essen', $3, $4) returning id", [name, `e2e-${key}-${run}`, strength, admin]);
  await testDb().query("insert into team_members (team_id, user_id, role) values ($1, $2, 'admin')", [rows[0].id, admin]);
  return { id: rows[0].id as string, admin, slug: `e2e-${key}-${run}` };
}

test("Offene Spiele: öffentlich mit Nummer, Ampel pro Spieler, Stärke und Herausfordern", async ({ browser }) => {
  const home = await seedTeam("bhome", `Board Heim ${run}`, 4);
  const away = await seedTeam("baway", `Board Gast ${run}`, 2);
  const { rows } = await testDb().query("insert into matches (home_team_id, away_team_id, starts_at, duration_min, status) values ($1, $2, now() + interval '3 days', 60, 'lobby') returning id, number", [home.id, away.id]);
  const matchId = rows[0].id as string;
  const number = rows[0].number as number;
  // Heim: Admin (nur in der Lobby), Spieler 2 bereit und bezahlt; Gast: Admin in der Lobby
  const p2 = await seedUser("bp2", `Bereit Spieler ${run}`);
  await testDb().query("insert into team_members (team_id, user_id, role) values ($1, $2, 'player')", [home.id, p2]);
  await testDb().query("insert into match_participants (match_id, user_id, team_id) values ($1, $2, $3), ($1, $4, $3), ($1, $5, $6)", [matchId, home.admin, home.id, p2, away.admin, away.id]);
  await testDb().query("update match_participants set ready_at = now(), paid_cents = 1000 where match_id = $1 and user_id = $2", [matchId, p2]);

  const anon = await (await browser.newContext()).newPage();
  await anon.goto("/suche");
  const card = anon.getByTestId("lobby-board").getByTestId("board-entry").filter({ hasText: `Board Heim ${run}` });
  await expect(card).toBeVisible();
  await expect(card.getByTestId("game-number")).toHaveText(`#${number}`);
  await expect(card).toContainText("Wartet auf Spieler");
  await expect(card).toContainText("Siegchance nach Elo");
  await expect(card).toContainText("Stärke 4/5");
  await expect(card).toContainText("Stärke 2/5");
  // Datenschutz (Vertrag 012 AC-12/AC-20): Gaeste sehen nur Zahlen und Initialen, KEINE Ampel je Person und keine Legende
  const lights = await card.getByTestId("board-player").evaluateAll((els) => els.map((e) => e.getAttribute("data-light")));
  expect(lights).toHaveLength(3);
  expect(lights).toEqual([null, null, null]);
  await expect(card.getByTestId("board-team").first()).toContainText("1 von 2 bereit");
  await expect(anon.getByTestId("light-legend")).toHaveCount(0);
  expect(await anon.content()).not.toContain("data-light=");
  // angemeldeter Teilnehmer: Ampel je Person weiter sichtbar (Heim: orange + rot, Gast: rot), mit Legende
  const member = await (await browser.newContext()).newPage();
  await newUser(member, "boardmem");
  const memberId = (await testDb().query("select id from users where email = $1", [`boardmem-${run}@test.local`])).rows[0].id as string;
  await testDb().query("insert into team_members (team_id, user_id, role) values ($1, $2, 'player')", [home.id, memberId]);
  await testDb().query("insert into match_participants (match_id, user_id, team_id) values ($1, $2, $3)", [matchId, memberId, home.id]);
  await member.goto("/suche");
  const memberCard = member.getByTestId("lobby-board").getByTestId("board-entry").filter({ hasText: `Board Heim ${run}` });
  await expect(memberCard).toBeVisible();
  const ownLights = await memberCard.getByTestId("board-player").evaluateAll((els) => els.map((e) => e.getAttribute("data-light")));
  expect(ownLights.every((l) => l !== null)).toBe(true);
  expect(ownLights).toContain("red");
  await expect(member.getByTestId("light-legend")).toBeVisible();
  // Pilot-P2: Team- und Spielerlinks in der Liste mindestens 44 px hoch (Touch-Ziel)
  const linkHoehen = await memberCard.locator("[data-testid=board-team] a:visible, [data-testid=board-player] a:visible").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height)));
  expect(linkHoehen.length).toBeGreaterThan(0);
  expect(linkHoehen.filter((h) => h < 44)).toEqual([]);
  await expect(card.getByRole("link", { name: "Zur Lobby" })).toBeVisible(); // in einer Lobby stehen schon beide Teams: kein Herausfordern mehr

  // Genug Spieler bereit (Status confirmed), aber die Captains haben noch nicht bestätigt: weder „Bestätigt“ noch Grün (Backlog 728)
  await testDb().query("update matches set status = 'confirmed' where id = $1", [matchId]);
  await member.reload();
  await expect(memberCard).toBeVisible(); // erst gerendert, sonst wären die Verneinungen darunter leer-grün
  await expect(memberCard.getByTestId("board-player").first()).toBeVisible();
  await expect(memberCard).not.toContainText("Bestätigt");
  await expect(memberCard.locator('[data-testid=board-player][data-light="green"]')).toHaveCount(0);

  // In der Lobby selbst sieht der Teilnehmer vor den Bestätigungen die Ampel mit Legende
  const boardUrl = member.url();
  await member.goto(`/lobby/${matchId}`);
  await expect(member.getByTestId("light-legend").locator("visible=true")).toBeVisible();
  await member.goto(boardUrl);

  // Beide Captains haben bestätigt: die Bereiten werden grün
  await testDb().query("update matches set home_final_at = now(), away_final_at = now() where id = $1", [matchId]);
  await anon.reload();
  await expect(card).toContainText("Bestätigt");
  const after = await card.getByTestId("board-player").evaluateAll((els) => els.map((e) => e.getAttribute("data-light")));
  expect(after).toEqual([null, null, null, null]); // (4 Plaetze mit dem angemeldeten Teilnehmer) Gaeste: auch nach Bestaetigung keine Ampel je Person
  await member.reload();
  const afterOwn = await memberCard.getByTestId("board-player").evaluateAll((els) => els.map((e) => e.getAttribute("data-light")));
  expect(afterOwn).toContain("green");

  // Die Lobby selbst ist für Gäste lesbar, mit Nummer und Ampel
  await clickLinkUntilUrl(anon, card.getByRole("link", { name: "Zur Lobby" }), new RegExp(`/lobby/${matchId}$`));
  await expect(anon.getByTestId("game-number").filter({ hasText: "Spiel #" }).locator("visible=true")).toContainText(`Spiel #${number}`);
  await expect(anon.getByTestId("win-chance").locator("visible=true")).toContainText("Siegchance");
  // Gaeste: keine Legende, keine Ampel je Person (AC-12/AC-20); die vorige Seite bleibt im Cache verborgen im DOM
  await expect(anon.getByTestId("light-legend").locator("visible=true")).toHaveCount(0);
  await expect(anon.locator("[data-light]").locator("visible=true")).toHaveCount(0);
  // nach beiden Bestätigungen führt die Lobby den Teilnehmer in die Übersicht; dort sind die Bereiten grün
  await member.goto(`/lobby/${matchId}`);
  await expect(member).toHaveURL(new RegExp(`/lobby/${matchId}/uebersicht$`));
  await expect(member.locator('[data-light="green"]').locator("visible=true").first()).toBeVisible();
  await expect(anon.getByRole("link", { name: "Anmelden" }).locator("visible=true").first()).toBeVisible();

  // Eine Lobby mit zwei Teams kann niemand mehr herausfordern
  const c = await (await browser.newContext()).newPage();
  await newUser(c, "bch");
  await createTeam(c, `Board Dritte ${run}`);
  await c.goto("/suche");
  await expect(c.getByTestId("lobby-board").getByTestId("board-entry").filter({ hasText: `Board Heim ${run}` }).getByRole("button", { name: `Board Heim ${run} herausfordern` })).toHaveCount(0);

  // auch auf der Startseite
  await anon.goto("/");
  await expect(anon.getByTestId("lobby-board").getByTestId("board-entry").filter({ hasText: `Board Heim ${run}` })).toBeVisible();
});

test("Spielsuche mit festem Termin steht mit Nummer, Kader und Herausfordern öffentlich in der Liste", async ({ browser }) => {
  const a = await (await browser.newContext()).newPage();
  await newUser(a, "bsa");
  const teamA = `Board Suche ${run}`;
  await createTeam(a, teamA);
  await a.goto("/app/suche/neu");
  await a.getByLabel(/Anstoß/).fill(futureLocal(8));
  await clickWhenReady(a, "Spielsuche erstellen");
  await expect(a).toHaveURL(/\/suche\/[0-9a-f-]{36}$/);
  const requestId = a.url().split("/").pop()!;
  const number = (await query<{ number: number }>("select number from match_requests where id = $1", [requestId]))[0].number;

  const anon = await (await browser.newContext()).newPage();
  await anon.goto("/suche");
  const card = anon.getByTestId("lobby-board").getByTestId("board-entry").filter({ hasText: teamA });
  await expect(card.getByTestId("game-number")).toHaveText(`#${number}`);
  await expect(card).toContainText("Gegner gesucht");
  await expect(card).toContainText("1 Spieler"); // Gaeste: nur Anzahl und Initialen (AC-12/AC-20), kein Name
  await expect(card).toContainText("SB");
  await expect(card).not.toContainText("Spieler bsa");
  await expect(card.getByRole("link", { name: "Anmelden und Team herausfordern" })).toBeVisible();

  // Wird die Suche angenommen, behält das Spiel die Nummer
  const b = await (await browser.newContext()).newPage();
  await newUser(b, "bsb");
  await createTeam(b, `Board Gegner ${run}`);
  await b.goto(`/suche/${requestId}`);
  await acceptChallenge(b);
  await expect(b.getByTestId("game-number").filter({ hasText: "Spiel #" })).toContainText(`Spiel #${number}`);
});

// Pilot-P2 (PR B, R-T410): auch die Links der Suchkarten (Team, Herausforderungs-Ziel, Kader der offenen Suche) mindestens 44 px; je ein Bild Handy/Desktop zur Dichte (Anhang des Tests)
test("Suchkarten: Team-, Ziel- und Kader-Links mindestens 44 px, Karte bleibt auf dem Handy bedienbar", async ({ browser }, testInfo) => {
  const c = await (await browser.newContext()).newPage();
  await newUser(c, "bsc");
  const zielName = `Board Ziel ${run}`;
  await createTeam(c, zielName);
    const d = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await newUser(d, "bsd");
  const fordertName = `Board Fordert ${run}`;
  await createTeam(d, fordertName);
  // Herausforderung an genau ein Team (SearchCard mit challenge-target): direkt angelegt, weil die Oberfläche heute eine Lobby statt einer Anfrage erzeugt
  const ids = await query<{ id: string; name: string }>("select id, name from teams where name = any($1)", [[zielName, fordertName]]);
  const zielId = ids.find((x) => x.name === zielName)!.id;
  const fordertId = ids.find((x) => x.name === fordertName)!.id;
  await query("insert into match_requests (team_id, city, starts_at, duration_min, strength, visibility, status, target_team_id) values ($1, 'Essen', now() + interval '8 days', 60, 3, 'public', 'open', $2)", [fordertId, zielId]);

  await d.goto("/suche");
  const karte = d.getByTestId("lobby-board").getByTestId("board-entry").filter({ hasText: fordertName });
  await expect(karte).toBeVisible();
  await expect(karte.getByTestId("challenge-target")).toBeVisible();
  testInfo.annotations.push({ type: "karten-hoehe-390", description: String(Math.round((await karte.boundingBox())!.height)) });
  await karte.screenshot({ path: testInfo.outputPath("suchkarte-390.png") });
  await d.setViewportSize({ width: 1280, height: 900 });
  await karte.screenshot({ path: testInfo.outputPath("suchkarte-1280.png") });
  await d.setViewportSize({ width: 390, height: 844 });
  const hoehen = await karte.locator("[data-testid=board-team] a:visible, [data-testid=challenge-target] a:visible").evaluateAll((els) => els.map((e) => ({ text: (e as HTMLElement).innerText.trim().slice(0, 24), h: Math.round(e.getBoundingClientRect().height) })));
  expect(hoehen.length, "Team- und Zielteam-Link vorhanden").toBeGreaterThanOrEqual(2);
  expect(hoehen.filter((x) => x.h < 44), "Links unter 44 px").toEqual([]);
  expect(await d.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true); // kein seitliches Scrollen
});
