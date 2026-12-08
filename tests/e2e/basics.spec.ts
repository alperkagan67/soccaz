import { expect, test } from "@playwright/test";
import { closeContexts, createTeam, newUser, run } from "./helpers";
import { profilFuerMitglieder, query, setPlatformSetting } from "./helpers-db";
import { ZAHLUNGEN_AUS_HINWEIS } from "@/lib/zahlungen-aus";
import { clickReady, clickWhenReady } from "./flows";

test.describe.configure({ mode: "serial" });
test.setTimeout(120_000);

test.afterEach(async ({ browser }) => {
  await closeContexts(browser);
});

test("Startseite erklärt die Plattform in vier Schritten mit Preis und Zahlen", async ({ page }) => {
  await setPlatformSetting("payments_enabled", true); // die Hilfe zeigt "Geld und Zahlung" nur bei Zahlungen AN (bei AUS: Hinweissatz, siehe nächster Test und zahlungen-aus-matrix)
  await page.goto("/");
  const how = page.getByTestId("how-it-works");
  await expect(how.getByRole("heading", { name: "So funktioniert Socaz" })).toBeVisible();
  for (const step of ["Team gründen", "Gegner finden", "Termin wählen, Halle streichen", "Spielen und zählen"]) await expect(how.getByText(step, { exact: true })).toBeVisible();
  await expect(how.getByText(/80,00/)).toBeVisible(); // Hallenpreis aus den Preisregeln
  await expect(page.getByTestId("platform-stats")).toContainText("Teams");
  await how.getByRole("link", { name: /Hilfe und Fragen/ }).click();
  await expect(page).toHaveURL(/\/hilfe$/);
  await expect(page.getByRole("heading", { name: "Hilfe und Fragen" })).toBeVisible();
  try {
    await page.getByText("Wie viel zahle ich genau?").click();
    await expect(page.getByText(/Je mehr mitspielen/)).toBeVisible();
  } finally {
    await setPlatformSetting("payments_enabled", false); // Standard der Umgebung wiederherstellen
  }
  await page.goto("/kontakt");
  await expect(page.getByRole("heading", { name: "Kontakt" })).toBeVisible();
});

test("Hilfe bei Zahlungen AUS: kein Abschnitt zu Preis und Zahlung, stattdessen der Hinweissatz", async ({ page }) => {
  await setPlatformSetting("payments_enabled", false);
  await page.goto("/hilfe");
  await expect(page.getByRole("heading", { name: "Hilfe und Fragen" })).toBeVisible();
  await expect(page.getByText("Wie viel zahle ich genau?")).toHaveCount(0);
  await expect(page.getByText(ZAHLUNGEN_AUS_HINWEIS).first()).toBeAttached();
});

test("Kein Guthaben: weder Karte, noch Betrag in der Kopfleiste; keine Guthaben-Seite (012 M6a)", async ({ browser }) => {
  const p = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  await newUser(p, "bwal");
  await expect(p.getByTestId("first-steps")).toContainText("Team gründen"); // neue Nutzer bekommen eine Starthilfe
  await expect(p.getByTestId("wallet-card")).toHaveCount(0);
  await expect(p.getByTestId("header-wallet")).toHaveCount(0);
  await expect(p.getByRole("banner")).not.toContainText(/Guthaben|Aufladen/);
  await expect(p.getByRole("main")).not.toContainText(/Guthaben|Aufladen/);
  for (const link of ["Mein Profil", "Rangliste", "Einstellungen", "Hilfe"]) await expect(p.getByRole("navigation", { name: "Schnellzugriff" }).getByRole("link", { name: link })).toBeVisible();
});

test("Teamverzeichnis mit Suche", async ({ browser }) => {
  const p = await (await browser.newContext()).newPage();
  await newUser(p, "bdir");
  await createTeam(p, `Verzeichnis ${run}`);
  const anon = await (await browser.newContext()).newPage();
  await anon.goto(`/teams?q=${encodeURIComponent(`Verzeichnis ${run}`)}`);
  await expect(anon.getByRole("link", { name: new RegExp(`Verzeichnis ${run}`) })).toBeVisible();
  await anon.goto(`/teams?q=${encodeURIComponent("gibt-es-nicht-xyz")}`);
  await expect(anon.getByText("Keine Teams gefunden.")).toBeVisible();
});

test("Teamverwaltung: Admin ernennen, bearbeiten, Mitglied verlässt, Auflösen", async ({ browser }) => {
  const admin = await (await browser.newContext()).newPage();
  const member = await (await browser.newContext()).newPage();
  admin.on("dialog", (d) => void d.accept());
  member.on("dialog", (d) => void d.accept());
  await newUser(admin, "badm");
  await newUser(member, "bmem");
  const name = `Verwaltet ${run}`;
  await createTeam(admin, name);
  const teamUrl = admin.url();
  const memberId = (await query<{ id: string }>("select id from users where email = $1", [`bmem-${run}@test.local`]))[0].id;
  const teamId = (await query<{ id: string }>("select id from teams where name = $1", [name]))[0].id;
  await query("insert into team_members (team_id, user_id, role) values ($1, $2, 'player')", [teamId, memberId]);

  await admin.goto(teamUrl);
  await admin.waitForLoadState("networkidle");
  // Der Spieler sieht keine Verwaltung, aber „Team verlassen“
  await member.goto(teamUrl);
  await expect(member.getByTestId("team-settings")).toHaveCount(0);
  await expect(member.getByRole("button", { name: "Team verlassen" })).toBeVisible();

  // Bearbeiten
  await admin.getByText("Team verwalten").click();
  await admin.getByLabel("Teamname").fill(`${name} neu`);
  await clickWhenReady(admin, "Änderungen speichern");
  await expect(admin.getByText("Gespeichert.")).toBeVisible();
  await expect(admin.getByRole("heading", { name: `${name} neu` })).toBeVisible();

  // Zum Admin machen, dann kann der erste Admin gehen
  const row = admin.getByTestId("member").filter({ hasText: "Spieler bmem" });
  await row.getByRole("button", { name: "Zum Admin machen" }).click();
  await expect.poll(async () => (await query<{ role: string }>("select role from team_members where team_id = $1 and user_id = $2", [teamId, memberId]))[0].role).toBe("admin");

  await admin.getByRole("button", { name: "Team verlassen" }).click();
  await expect(admin).toHaveURL(/\/app$/, { timeout: 30_000 });
  const adminId = (await query<{ id: string }>("select id from users where email = $1", [`badm-${run}@test.local`]))[0].id;
  expect((await query("select 1 from team_members where team_id = $1 and user_id = $2", [teamId, adminId])).length).toBe(0);
  await expect(admin.getByText(`${name} neu`)).toHaveCount(0);

  // Das letzte Mitglied löst das Team auf
  await member.reload();
  await member.getByText("Team verwalten").click();
  await member.getByRole("button", { name: "Team auflösen" }).click();
  await expect(member).toHaveURL(/\/app$/, { timeout: 30_000 });
  await member.goto(teamUrl);
  await expect(member.getByRole("heading", { name: "Seite nicht gefunden" })).toBeVisible();
});

test("Profile: Steckbrief, Form, Elo-Verlauf, Direktvergleich", async ({ browser }) => {
  const a = await (await browser.newContext()).newPage();
  const b = await (await browser.newContext()).newPage();
  await newUser(a, "pfa");
  await newUser(b, "pfb");
  await profilFuerMitglieder(`pfa-${run}@test.local`, `pfb-${run}@test.local`);
  const nameA = `Profil A ${run}`;
  const nameB = `Profil B ${run}`;
  await createTeam(a, nameA);
  await createTeam(b, nameB);
  const idA = (await query<{ id: string }>("select id from users where email = $1", [`pfa-${run}@test.local`]))[0].id;
  const teamA = (await query<{ id: string; slug: string }>("select id, slug from teams where name = $1", [nameA]))[0];
  const teamB = (await query<{ id: string }>("select id from teams where name = $1", [nameB]))[0];

  // Steckbrief des Spielers und des Teams
  await a.goto("/app/einstellungen/profil");
  await a.waitForLoadState("networkidle");
  await a.getByLabel("Steckbrief (optional)").fill(`Spiele seit zehn Jahren ${run}`);
  await clickWhenReady(a, "Profil speichern");
  await expect(a.getByText("Gespeichert.").first()).toBeVisible();
  await a.goto(`/teams/${teamA.slug}`);
  await a.waitForLoadState("networkidle");
  await a.getByText("Team verwalten").click();
  await a.getByLabel("Über uns (optional)").fill(`Wir spielen dienstags ${run}`);
  await clickWhenReady(a, "Änderungen speichern");
  await expect(a.getByText("Gespeichert.")).toBeVisible();
  await a.reload();
  await expect(a.getByTestId("bio")).toContainText(`Wir spielen dienstags ${run}`);

  // zwei gespielte Spiele: A gewinnt 3:1 und verliert 0:1; dazu Elo-Verlauf
  const game = async (home: string, away: string, hs: number, as: number) => {
    const m = (await query<{ id: string }>("insert into matches (home_team_id, away_team_id, starts_at, duration_min, status, finalized_at) values ($1, $2, now() - interval '2 days', 60, 'played', now()) returning id", [home, away]))[0];
    await query("insert into match_results (match_id, home_score, away_score, confirmed_home, confirmed_away) values ($1, $2, $3, true, true)", [m.id, hs, as]);
    return m.id;
  };
  const m1 = await game(teamA.id, teamB.id, 3, 1);
  const m2 = await game(teamB.id, teamA.id, 1, 0);
  await query("insert into team_stats (team_id, matches, wins, losses, goals_for, goals_against, elo) values ($1, 2, 1, 1, 3, 2, 1010)", [teamA.id]);
  await query("insert into player_stats (user_id, matches, wins, losses, goals, elo) values ($1, 2, 1, 1, 3, 1012)", [idA]);
  for (const [i, mid] of [m1, m2].entries()) {
    await query("insert into rating_history (kind, subject_id, match_id, elo_before, elo_after, at) values ('team', $1, $2, $3, $4, now() - make_interval(hours => $5))", [teamA.id, mid, i === 0 ? 1000 : 1016, i === 0 ? 1016 : 1010, 5 - i]);
    await query("insert into rating_history (kind, subject_id, match_id, elo_before, elo_after, at) values ('user', $1, $2, $3, $4, now() - make_interval(hours => $5))", [idA, mid, i === 0 ? 1000 : 1016, i === 0 ? 1016 : 1012, 5 - i]);
  }
  await query("insert into match_participants (match_id, user_id, team_id) values ($1, $2, $3), ($4, $2, $3)", [m1, idA, teamA.id, m2]);

  const anon = await (await browser.newContext()).newPage();
  // Spielerprofil: für Gäste nicht öffentlich (AC-17, Entscheid t2q 2026-11-24: Anmeldung mit Rücksprung), Angemeldete sehen es
  await anon.goto(`/spieler/${idA}`);
  await expect(anon).toHaveURL(new RegExp(`/anmelden\\?next=${encodeURIComponent(`/spieler/${idA}`)}`));
  const viewer = await (await browser.newContext()).newPage();
  await newUser(viewer, "bprof");
  await viewer.goto(`/spieler/${idA}`);
  await expect(viewer.getByTestId("bio")).toContainText(`Spiele seit zehn Jahren ${run}`);
  await expect(viewer.getByTestId("sparkline")).toContainText("1000 → 1012");
  await expect(viewer.getByTestId("form")).toBeVisible();
  await expect(viewer.getByText("Siegquote")).toBeVisible();

  await anon.goto(`/teams/${teamA.slug}`);
  // Backlog B-b AC-2: Gäste sehen Teamname, Stadt und Spielerzahl, aber keine Spielernamen
  await expect(anon.getByRole("heading", { name: nameA })).toBeVisible();
  await expect(anon.getByTestId("roster-guest")).toContainText("1 Spieler");
  await expect(anon.getByTestId("member")).toHaveCount(0);
  expect(await anon.content()).not.toContain("Spieler pfa");
  await expect(anon.getByTestId("sparkline")).toContainText("Elo-Verlauf");
  await expect(anon.getByTestId("form").locator("span")).toHaveCount(2);
  await expect(anon.getByText("Tore pro Spiel").first()).toBeVisible();

  // Der Admin des anderen Teams sieht den Direktvergleich
  await b.goto(`/teams/${teamA.slug}`);
  await expect(b.getByTestId("member").filter({ hasText: "Spieler pfa" })).toBeVisible(); // eingeloggte Nutzer sehen den Kader
  await expect(b.getByTestId("roster-guest")).toHaveCount(0);
  await expect(b.getByTestId("head-to-head")).toContainText("1 Siege, 0 Remis, 1 Niederlagen");
});

test("Kopfleiste: Konto-Menü mit Meine Spiele, Einstellungen und Abmelden", async ({ browser }) => {
  const p = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  await newUser(p, "menu");
  const id = (await query<{ id: string }>("select id from users where email = $1", [`menu-${run}@test.local`]))[0].id;
  // Ursache des Rennens (CI zu #643): newUser kehrt zurück, sobald die ADRESSE /app ist; die Seite kann dann noch über /willkommen?next=%2Fapp nach /app laufen, und dieses späte Ziel
  // überschrieb den Klick auf „Mein Profil“. Gewartet wird auf den INHALT von /app: den gibt es erst, wenn die Weiterleitungen durch sind. („networkidle“ wirkt nach einer Client-Navigation nicht.)
  await expect(p.getByTestId("my-matches")).toBeVisible({ timeout: 30_000 });
  await clickReady(p.getByTestId("user-menu-button"));
  const menu = p.getByTestId("user-menu");
  await expect(menu.getByTestId("user-menu-name")).toContainText("menu"); // der Name steht ganz oben im Menü
  for (const item of ["Meine Spiele", "Mein Profil", "Benachrichtigungen", "Konto und Einstellungen", "Hilfe", "Abmelden"]) await expect(menu.getByRole("menuitem", { name: new RegExp(item) })).toBeVisible();
  // Mein Profil ist wieder ein eigener Eintrag (Textentscheid t9), Mein Bereich heißt Meine Spiele
  await menu.getByRole("menuitem", { name: "Mein Profil" }).click();
  await expect(p).toHaveURL(new RegExp(`/spieler/${id}$`));
  // Escape schließt das Menü
  await p.getByTestId("user-menu-button").click();
  await expect(p.getByTestId("user-menu")).toBeVisible();
  await p.keyboard.press("Escape");
  await expect(p.getByTestId("user-menu")).toHaveCount(0);
  await p.getByTestId("user-menu-button").click();
  await p.getByTestId("user-menu").getByRole("menuitem", { name: "Abmelden" }).click();
  await expect(p.getByRole("link", { name: "Anmelden" }).first()).toBeVisible({ timeout: 30_000 });
});

test("Spielerprofil wie ein Gamer-Profil: Spitzname, Nummer, Farbe, kommende und vergangene Spiele", async ({ browser }) => {
  const a = await (await browser.newContext()).newPage();
  await newUser(a, "gam");
  const nameA = `Gamer Team ${run}`;
  await createTeam(a, nameA);
  const id = (await query<{ id: string }>("select id from users where email = $1", [`gam-${run}@test.local`]))[0].id;
  const team = (await query<{ id: string }>("select id from teams where name = $1", [nameA]))[0].id;
  const rival = (await query<{ id: string }>("insert into teams (name, slug, city, created_by) values ($1, $2, 'Essen', $3) returning id", [`Gamer Rivale ${run}`, `e2e-gamer-${run}`, id]))[0].id;

  await a.goto("/app/einstellungen/profil");
  await a.waitForLoadState("networkidle");
  await a.getByLabel("Spitzname").fill("Der Hammer");
  await a.getByLabel("Rückennummer").fill("10");
  await a.getByLabel("Starker Fuß").selectOption("links");
  await a.getByLabel("Lieblingsverein").fill("FC Schalke");
  await a.getByText("Violett").evaluate((el) => (el.closest("label")!.querySelector("input") as HTMLInputElement).click());
  await clickWhenReady(a, "Profil speichern");
  await expect(a.getByText("Gespeichert.").first()).toBeVisible();
  await profilFuerMitglieder(id); // neue Konten sind privat (0068); das Formular hat privat gespeichert

  // ein kommendes Spiel und zwölf gespielte (zwei Seiten Verlauf)
  const upcoming = (await query<{ id: string }>("insert into matches (home_team_id, away_team_id, starts_at, duration_min, status) values ($1, $2, now() + interval '3 days', 60, 'confirmed') returning id", [team, rival]))[0].id;
  await query("insert into match_participants (match_id, user_id, team_id) values ($1, $2, $3)", [upcoming, id, team]);
  for (let i = 0; i < 12; i++) {
    const m = (await query<{ id: string }>("insert into matches (home_team_id, away_team_id, starts_at, duration_min, status, finalized_at) values ($1, $2, now() - make_interval(days => $3), 60, 'played', now()) returning id", [team, rival, i + 1]))[0].id;
    await query("insert into match_results (match_id, home_score, away_score, confirmed_home, confirmed_away) values ($1, $2, 1, true, true)", [m, i]);
    await query("insert into match_participants (match_id, user_id, team_id) values ($1, $2, $3)", [m, id, team]);
  }

  // `anon` ist hier ein angemeldeter Betrachter: das Profil ist für Gäste nicht öffentlich (AC-17, Entscheid t2q 2026-11-24)
  const anon = await (await browser.newContext()).newPage();
  await newUser(anon, "bgam");
  await anon.goto(`/spieler/${id}`);
  await expect(anon.getByTestId("nickname")).toContainText("Der Hammer");
  const card = anon.getByTestId("gamer-card");
  await expect(card).toContainText("Nr. 10");
  await expect(card).toContainText("Starker Fuß: links");
  await expect(card).toContainText("Lieblingsverein: FC Schalke");
  await expect(card).toHaveCSS("border-top-color", /./);
  await expect(anon.getByTestId("upcoming-match")).toHaveCount(1);
  await expect(anon.getByTestId("upcoming-match")).toContainText(`${nameA} gegen Gamer Rivale ${run}`);
  await expect(anon.getByTestId("past-match")).toHaveCount(10);
  await anon.getByRole("link", { name: "Ältere" }).click();
  await expect(anon).toHaveURL(/seite=2/);
  await expect(anon.getByTestId("past-match")).toHaveCount(2);
  await expect(anon.getByRole("link", { name: "Neuere" })).toBeVisible();
});

test("Startseite zeigt offene Matchmaking-Suchen für alle, mit Anmelden zum Antreten", async ({ browser }) => {
  const a = await (await browser.newContext()).newPage();
  await newUser(a, "hom");
  const nameA = `Home Suche ${run}`;
  await createTeam(a, nameA);
  const teamId = (await query<{ id: string }>("select id from teams where name = $1", [nameA]))[0].id;
  const userId = (await query<{ id: string }>("select id from users where email = $1", [`hom-${run}@test.local`]))[0].id;
  await query("update matchmaking_queue set status = 'cancelled' where status = 'waiting'");
  const from = new Date(Date.now() + 3 * 86_400_000);
  from.setUTCHours(17, 0, 0, 0);
  const to = new Date(from.getTime() + 3 * 3_600_000);
  await query("insert into matchmaking_queue (team_id, created_by, city, duration_min, windows, note, expires_at) values ($1, $2, 'Essen', 60, $3::jsonb, 'Locker, bitte pünktlich', now() + interval '2 days')", [teamId, userId, JSON.stringify([{ from: from.toISOString(), to: to.toISOString() }])]);

  const anon = await (await browser.newContext()).newPage();
  await anon.goto("/");
  const card = anon.getByTestId("lobby-board").getByTestId("board-entry").filter({ hasText: nameA });
  await expect(card).toBeVisible();
  await expect(card).toContainText("Elo");
  await expect(card).toContainText("Locker, bitte pünktlich");
  await expect(card.getByRole("link", { name: "Anmelden und Team herausfordern" })).toBeVisible();
  await query("update matchmaking_queue set status = 'cancelled' where team_id = $1", [teamId]);
});

test("Untere Leiste (Handy): Teamspiel, Privatspiel, Mittelknopf Spiel suchen, Turniere, Profil", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage();
  await newUser(p, "nav");
  await p.goto("/");
  await p.waitForLoadState("networkidle");
  const nav = p.getByRole("navigation", { name: "Hauptnavigation" });
  for (const name of ["Teamspiel", "Privatspiel", "Spiel suchen", "Turniere", "Profil"]) await expect(nav.getByRole("link", { name })).toBeVisible();
  // Mittelknopf liegt in der Mitte der Leiste
  const box = await nav.getByRole("link", { name: "Spiel suchen" }).boundingBox();
  expect(Math.abs(box!.x + box!.width / 2 - 195)).toBeLessThan(6);
  // Touch-Ziele mindestens 44 px
  for (const name of ["Teamspiel", "Privatspiel", "Spiel suchen", "Turniere", "Profil"]) {
    const b = await nav.getByRole("link", { name }).boundingBox();
    expect(b!.height, name).toBeGreaterThanOrEqual(44);
    expect(b!.width, name).toBeGreaterThanOrEqual(44);
  }
  // Der Mittelknopf führt zur Suche und ist dann als aktuelle Seite markiert
  await nav.getByRole("link", { name: "Spiel suchen" }).click();
  await expect(p).toHaveURL(/\/suche$/, { timeout: 30_000 });
  await p.waitForLoadState("networkidle");
  await expect(nav.getByRole("link", { name: "Spiel suchen" })).toHaveAttribute("aria-current", "page");
  await expect(p.getByRole("heading", { name: /Offene Spiele/ })).toBeVisible();
  // Aktive Seite: Turniere
  await nav.getByRole("link", { name: "Turniere" }).click();
  await expect(p).toHaveURL(/\/turniere$/, { timeout: 30_000 });
  await p.waitForLoadState("networkidle");
  await expect(nav.getByRole("link", { name: "Turniere" })).toHaveAttribute("aria-current", "page");
  // Privatspiel und Teamspiel
  await nav.getByRole("link", { name: "Privatspiel" }).click();
  await expect(p).toHaveURL(/\/app\/privatspiel\/neu$/, { timeout: 30_000 });
  await p.waitForLoadState("networkidle");
  await expect(nav.getByRole("link", { name: "Privatspiel" })).toHaveAttribute("aria-current", "page");
  // Teamspiel: direkt aufrufen, weil die Dev-Schaltfläche von Next.js im Entwicklungsmodus über dem linken Eintrag liegt.
  await expect(nav.getByRole("link", { name: "Teamspiel" })).toHaveAttribute("href", "/matchmaking");
  await p.goto("/matchmaking");
  await p.waitForLoadState("networkidle");
  await expect(nav.getByRole("link", { name: "Teamspiel" })).toHaveAttribute("aria-current", "page");
  await nav.getByRole("link", { name: "Profil" }).click();
  await expect(p).toHaveURL(/\/app$/, { timeout: 30_000 });
  await p.waitForLoadState("networkidle");
  await expect(nav.getByRole("link", { name: "Profil" })).toHaveAttribute("aria-current", "page");
  await ctx.close();
});

test("Untere Leiste für Gäste: Mittelknopf zur Suche, Profil zur Anmeldung", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage();
  await p.goto("/");
  await p.waitForLoadState("networkidle");
  const nav = p.getByRole("navigation", { name: "Hauptnavigation" });
  await expect(nav.getByRole("link", { name: "Profil" })).toHaveAttribute("href", /\/anmelden/);
  await nav.getByRole("link", { name: "Spiel suchen" }).click();
  await expect(p).toHaveURL(/\/suche$/, { timeout: 30_000 });
  await p.waitForLoadState("networkidle");
  await nav.getByRole("link", { name: "Profil" }).click();
  await expect(p).toHaveURL(/\/anmelden/, { timeout: 30_000 });
  await p.waitForLoadState("networkidle");
  await ctx.close();
});

test("Hell und Dunkel folgen der Systemeinstellung, kein horizontales Scrollen (390 px und Desktop)", async ({ browser }) => {
  test.setTimeout(300_000); // acht Seiten in zwei Größen, im Entwicklungsmodus mit Kompilierung
  for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 800 }]) {
    const ctx = await browser.newContext({ viewport, colorScheme: "dark" });
    const p = await ctx.newPage();
    for (const path of ["/", "/suche", "/turniere", "/matchmaking"]) {
      await p.goto(path);
      await p.waitForLoadState("networkidle");
      const bg = (scheme: string) => p.evaluate(() => getComputedStyle(document.body).backgroundColor).then((c) => `${scheme}:${c}`);
      expect(await bg("dark")).toBe("dark:rgb(15, 25, 20)"); // #0f1914
      await p.emulateMedia({ colorScheme: "light" }); // Wechsel ohne Neuladen
      expect(await bg("light")).toBe("light:rgb(221, 229, 224)"); // #dde5e0
      expect(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `${path} ${viewport.width}`).toBe(true);
      await p.emulateMedia({ colorScheme: "dark" });
    }
    // Ab sm gibt es die Kopfleiste und keine untere Leiste
    const nav = p.getByRole("navigation", { name: "Hauptnavigation" });
    if (viewport.width >= 640) await expect(nav).toBeHidden();
    else await expect(nav).toBeVisible();
    await ctx.close();
  }
});
