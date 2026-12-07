import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { auditPasses, groupEvaluations, summarize, type Evaluated } from "../../src/lib/contrast-audit";
import { axeMelden } from "./axe-meldung";
import { clickReady, setupLobby } from "./flows";
import { knockout } from "../../src/lib/tournament";
import { addTeamMember, closeContexts, closeTestDb, devLogin, run, seedUser, teamIdByName, testDb } from "./helpers";
import { newUserLook } from "./helpers-look";
import { measurePage } from "./kontrast/messen";
import { seedWorld, type World } from "./kontrast/seiten";
import { query, setPlatformSetting, startMatchNow, userIdByEmail } from "./helpers-db";
import { e2eBaseUrl } from "./base-url";

// Paket 5a-1: Teams, Spiele und Spieler im Look (Schalter look_start_enabled), als Hülle um die unveränderten Seiten.
// Die Daten (Teams, Spiel) entstehen mit Schalter AUS (die geteilten Helfer arbeiten mit der bisherigen Oberfläche); danach schaltet der Test ein.
// Mit BILDER_ZIEL=<Ordner> legt der Lauf Bilder bei 390 und 1440 ab.
const BILDER = process.env.BILDER_ZIEL;
/** Politur 2: Zahl der sichtbaren GEFÜLLTEN Akzentflächen (Knopf oder Link, mindestens 36 px hoch) auf der ganzen Seite inklusive Kopf und unterer Navigation. Ziel: höchstens eine je Bildschirm. */
async function gefuellteFlaechen(page: Page, imFenster = false): Promise<string[]> {
  return page.evaluate((imFenster) => {
    const probe = document.createElement("div");
    probe.style.background = "var(--accent)";
    document.body.appendChild(probe);
    const akzent = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return [...document.querySelectorAll("button, a, [role='button']")]
      .filter((e) => e.getClientRects().length > 0 && getComputedStyle(e).backgroundColor === akzent && e.getBoundingClientRect().height >= 36)
      .filter((e) => {
        if (!imFenster) return true;
        // im Fenster = wirklich zu sehen: mindestens ein Punkt der Fläche im Bild gehört ihr (nicht der Leiste, der Navigation oder der Kopfzeile davor); ein echter Knopf unterhalb der ersten Ansicht oder hinter der Leiste zählt nicht, einer der zwischen Leiste und Navigation hervorlugt schon
        const r = e.getBoundingClientRect();
        const a = Math.max(r.top, 0);
        const b = Math.min(r.bottom, innerHeight);
        for (let y = Math.ceil(a) + 1; y < b; y += 2) { for (const x of [r.left + 12, r.left + r.width / 2, r.right - 12]) { const el = document.elementFromPoint(x, y); if (el && e.contains(el)) return true; } }
        return false;
      })
      .map((e) => (e.textContent ?? "").trim().slice(0, 30));
  }, imFenster);
}
const DUNKEL = 150; // Summe der Kanäle (Rasengrund 15, 25, 20 liegt weit darunter, jedes Hell weit darüber)

test.describe.configure({ mode: "serial" });
test.setTimeout(240_000);

let matchId = "";
let matchIdFrisch = ""; // zweites Spiel in der Lobby-Phase mit Termin in der Zukunft (stimmige Lobby-Übersicht, kein „Spiel ist vorbei“)
let nameA = "";
let slugA = "";
let captainA = "";
let turnierId = "";
let welt: World | undefined; // reiche Daten (gespielte Spiele, Form, Kader) aus der Kontrast-Welt des Projekts

test.beforeAll(async ({ browser }) => {
  await setPlatformSetting("look_start_enabled", false);
  const lobby = await setupLobby(browser, "lksei");
  matchId = lobby.matchId;
  nameA = lobby.nameA;
  const teamId = await teamIdByName(nameA);
  slugA = (await query<{ slug: string }>("select slug from teams where id = $1", [teamId]))[0].slug;
  captainA = `lkseia-${run}@test.local`;
  const frisch = await setupLobby(browser, "lkseif");
  matchIdFrisch = frisch.matchId;
  if (BILDER) {
    // lesbare Demo-Namen für die Bilder (nur bei Bildläufen; schlägt eine Umbenennung fehl, bleiben die Testnamen)
    const umbenennen = async (tabelle: "teams" | "users", spalte: "name", alt: string, neu: string) => {
      try {
        await query(`update ${tabelle} set ${spalte} = $2 where ${tabelle === "users" ? "email" : "name"} = $1`, [alt, neu]);
      } catch {
        /* Testname bleibt */
      }
    };
    await umbenennen("teams", "name", nameA, "FC Rheinstahl");
    await umbenennen("teams", "name", frisch.nameA, "SV Grün-Weiß Essen");
    await umbenennen("teams", "name", frisch.nameB, "Blau-Gelb Gelsenkirchen");
    await umbenennen("users", "name", `lkseia-${run}@test.local`, "Jonas Weber");
    await umbenennen("users", "name", `lkseifa-${run}@test.local`, "Lena Schmidt");
    await umbenennen("users", "name", `lkseifb-${run}@test.local`, "Tobias Braun");
    nameA = "FC Rheinstahl";
  }
  await startMatchNow(matchId, 5);
  welt = await seedWorld("lksei");
  // zwei Kommentare des Gegners am Heimteam: der angemeldete Spieler sieht daran den Knopf „Melden“ (Tippfläche wird gemessen)
  const heim = (await query<{ id: string }>("select id from teams where name like $1 order by created_at desc limit 1", ["Kontrast Heim lksei %"]))[0]?.id;
  const gegner = await userIdByEmail(`kzglksei-${run}@test.local`);
  // die Zahlen einer Mannschaft kommen aus team_stats (die Kontrast-Welt legt sie nicht an): sechs Spiele, damit Statistik-Karten und Elo erscheinen
  if (heim) await query("insert into team_stats (team_id, matches, wins, draws, losses, goals_for, goals_against, elo) values ($1, 6, 4, 1, 1, 12, 7, 1040) on conflict (team_id) do update set matches = 6, wins = 4, draws = 1, losses = 1, goals_for = 12, goals_against = 7, elo = 1040", [heim]);
  // ein öffentliches Turnier mit Anmeldung (Veranstalter ist der Spieler der Kontrast-Welt)
  const veranstalter = await userIdByEmail(welt.players.spieler.email);
  turnierId = (
    await query<{ id: string }>(
      `insert into tournaments (organizer_id, name, city, starts_on, format, max_teams, total_cents, hourly_cents, duration_min, final_share_cents, status, registration_deadline, starts_at, is_private, price_round, venue_access_required_snapshot, commission_percent_snapshot)
       values ($1, $2, 'Essen', (now() + interval '9 days')::date, 'knockout', 8, 16000, 8000, 120, 1000, 'registration', now() + interval '5 days', now() + interval '9 days', false, 1, false, 10.00) returning id`,
      [veranstalter, `Look-Cup ${run}`],
    )
  )[0].id;
  if (heim) for (const text of ["Faires Spiel, gern wieder.", "Pünktlich und freundlich."]) await query("insert into comments (target_type, target_id, author_id, body) values ('team', $1, $2, $3)", [heim, gegner, text]);
  await lobby.a.context().close();
  await lobby.b.context().close();
  await setPlatformSetting("look_start_enabled", true);
});
test.afterAll(async () => {
  await setPlatformSetting("look_start_enabled", false);
  await closeTestDb();
});
test.afterEach(async ({ browser }) => {
  await closeContexts(browser);
});

const helligkeit = (farbe: string): number | null => {
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/.exec(farbe);
  if (!m || (m[4] !== undefined && Number(m[4]) === 0)) return null;
  return Number(m[1]) + Number(m[2]) + Number(m[3]);
};
const hintergrund = (page: Page) => page.locator("body").evaluate((el) => getComputedStyle(el).backgroundColor);

async function bild(page: Page, name: string, breite: number) {
  if (!BILDER) return;
  mkdirSync(BILDER, { recursive: true });
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  await page.setViewportSize({ width: breite, height: 900 });
  await page.waitForTimeout(300);
  const hoehe = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.setViewportSize({ width: breite, height: Math.min(Math.max(hoehe, 800), 7000) });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${BILDER}/${name}-${breite}.png` });
}

/** Kontrast der gerenderten Seite mit der Messung des Projekts (AC-27, pixelbasiert: erfasst auch Text über dem Rasenverlauf, den axe nur als „unvollständig“ meldet). Befunde werden NICHT gelockert. */
async function kontrastMessen(page: Page, name: string, viewport: number, sammeln: Evaluated[]) {
  const res = await measurePage(page, { page: name, role: "gast", scheme: "light", viewport });
  sammeln.push(...res.evaluated);
  for (const f of res.errors) console.log(`[kontrast] ${name}: Messfehler: ${f}`);
}
function kontrastAuswerten(liste: Evaluated[], was: string) {
  const z = summarize(liste);
  console.log(`[kontrast] ${was}: ${z.total} Messpunkte, ${z.fail} durchgefallen, ${z.unlesbar} unlesbar`);
  for (const g of groupEvaluations(liste).filter((x) => x.example.status === "fail")) {
    const raw = g.example.raw;
    console.log(`[kontrast] ${was}: BEFUND ${raw.page}: ${raw.selector} (${raw.sample.slice(0, 40)}) ${g.example.ratio.toFixed(2)}:1 < ${g.example.limit}:1 (${g.count}x)`);
  }
  expect(liste.length, `${was}: es wurde gemessen`).toBeGreaterThan(0);
  expect(auditPasses(liste), `${was}: Kontrast der Look-Seiten (Befunde siehe Ausgabe)`).toBe(true);
}

/** Die Seite steht im Look: dunkel trotz hellem System, die kompakte Look-Fußzeile ist da und die bisherige Fußzeile ist ausgeblendet, kein seitliches Scrollen. */
async function imLook(page: Page, was: string) {
  await expect(page.locator("[data-testid='look-fuss']:visible").first(), `${was}: Look-Fußzeile`).toBeVisible({ timeout: 60_000 });
  expect(helligkeit(await hintergrund(page)), `${was}: dunkel trotz hellem Schema`).toBeLessThan(DUNKEL);
  await expect(page.locator("body > footer"), `${was}: die bisherige Fußzeile ist ausgeblendet`).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `${was}: kein seitliches Scrollen`).toBe(true);
}

for (const [breite, hoehe] of [[390, 844], [1440, 900]] as const) {
  test(`Gast (helles System) bei ${breite} px: Teamliste, Teamseite, Spieleliste, Spielseite, Spielerliste, Hilfe und Rechtstexte im Look, axe`, async ({ browser }) => {
    const page = await (await browser.newContext({ viewport: { width: breite, height: hoehe }, colorScheme: "light" })).newPage();
    const seiten: [string, string, string][] = [
      ["/teams", "Teamliste", "teamliste"],
      [`/teams/${slugA}`, "Teamseite", "teamseite"],
      ["/spiele", "Spieleliste", "spieleliste"],
      [`/spiele/${matchId}`, "Spielseite", "spielseite"],
      ["/spieler", "Spielerliste", "spielerliste"],
      ["/turniere", "Turnierliste", "turnierliste"],
      [`/turniere/${turnierId}`, "Turnierseite", "turnierseite"],
      ["/rangliste", "Rangliste", "rangliste"],
      ["/ligen", "Ligen", "ligen"],
      ["/suche", "Spielsuche", "suche"],
      ["/mitspieler", "Mitspieler gesucht", "mitspieler"],
      ["/profitag", "Profitag", "profitag"],
      ["/hilfe", "Hilfe", "hilfe"],
      ["/datenschutz", "Datenschutz", "datenschutz"],
      ["/impressum", "Impressum", "impressum"],
      ["/agb", "AGB", "agb"],
      ["/hausordnung", "Hausordnung", "hausordnung"],
    ];
    const gemessen: Evaluated[] = [];
    for (const [pfad, was, name] of seiten) {
      await page.goto(pfad);
      await expect(page.getByRole("heading", { level: 1 }).first(), `${was}: Überschrift`).toBeVisible({ timeout: 60_000 });
      await imLook(page, was);
      if (name === "teamliste") {
        const feld = await page.locator("form[role='search'] input[name='q']").boundingBox();
        expect(feld?.width ?? 0, "Suchfeld der Teamliste hat die Breite der Zeile (Platzhalter lesbar)").toBeGreaterThanOrEqual(Math.min(300, breite - 48));
        expect(feld?.height ?? 0, "Suchfeld mindestens 44 px hoch").toBeGreaterThanOrEqual(43.5);
      }
      const kleineLinks = await page.locator("main a.underline, main button.underline").evaluateAll((els) => els.filter((e) => e.getClientRects().length > 0 && !e.closest("p, li") && e.getBoundingClientRect().height < 43.5).map((e) => (e.textContent ?? "").trim().slice(0, 40))); // Links im Fließtext bleiben Teil der Zeile (WCAG 2.5.8: Ausnahme „Inline“)
      expect(kleineLinks, `${was}: Textlinks mit mindestens 44 px Tippfläche`).toEqual([]);
      if (name === "rangliste") {
        const eng = await page.locator("table th, table td").evaluateAll((els) => els.filter((e) => parseFloat(getComputedStyle(e).paddingLeft) < 8).length);
        expect(eng, "Rangliste: Tabellenzellen mit Abstand (Spalten kleben nicht)").toBe(0);
      }
      if (["hilfe", "datenschutz", "impressum", "agb", "hausordnung"].includes(name)) {
        // Lesetext: begrenzte Zeilenlänge, Zeilenabstand 1,55 bis 1,65, Links im Fließtext bleiben Inline (der Satz reißt nicht in Blöcke)
        const breiteText = await page.locator("[data-lesetext]").first().evaluate((e) => e.getBoundingClientRect().width);
        expect(breiteText, `${was}: Lesebreite höchstens ~68 Zeichen`).toBeLessThanOrEqual(760);
        const zeile = await page.locator("[data-lesetext] p, [data-lesetext] li").first().evaluate((e) => parseFloat(getComputedStyle(e).lineHeight) / parseFloat(getComputedStyle(e).fontSize));
        expect(zeile, `${was}: Zeilenabstand`).toBeGreaterThanOrEqual(1.55);
        expect(zeile, `${was}: Zeilenabstand`).toBeLessThanOrEqual(1.65);
        const anzeigen = await page.locator("[data-lesetext] p a, [data-lesetext] li a").evaluateAll((els) => els.map((e) => getComputedStyle(e).display));
        for (const d of anzeigen) expect(d, `${was}: Links im Fließtext sind Inline`).toBe("inline");
      }
      await bild(page, name, breite);
      await axeMelden(page, test.info(), `look-seiten-${name}-${breite}`);
      await kontrastMessen(page, `${name}`, breite, gemessen);
    }
    kontrastAuswerten(gemessen, `Gast ${breite} px`);
  });
}

/** Laufendes Turnier mit Baum (per DB, knockout() wie der Server) für den Baum im Look. */
async function baumTurnier(n: number) {
  const db = testDb();
  const org = await seedUser(`lkb${n}`, `Veranstalter Baum ${n}`);
  await db.query("update users set is_organizer = true where id = $1", [org]);
  const { rows } = await db.query(
    `insert into tournaments (organizer_id, name, city, starts_on, format, max_teams, status, starts_at, duration_min, match_minutes, is_private, final_share_cents, bracket_generated_at)
     values ($1, $2, 'Essen', (now() + interval '6 days')::date, 'knockout', $3, 'running', now() + interval '6 days', 120, 20, false, 0, now()) returning id`,
    [org, `Baum-Cup ${n} ${run}`, n],
  );
  const tid = rows[0].id as string;
  const teamIds: string[] = [];
  for (let k = 0; k < n; k++) {
    const cap = await seedUser(`lkbc${n}-${k}`, `Kapitaen ${n}-${k}`);
    const team = await db.query("insert into teams (name, slug, city, created_by) values ($1, $2, 'Essen', $3) returning id", [`Baum ${n}-${k} ${run}`, `baum-${n}-${k}-${run}`, cap]);
    await db.query("insert into team_members (team_id, user_id, role) values ($1, $2, 'admin')", [team.rows[0].id, cap]);
    await db.query("insert into tournament_teams (tournament_id, team_id, captain_id, ready_at, paid_ready_at) values ($1, $2, $3, now(), now())", [tid, team.rows[0].id, cap]);
    teamIds.push(team.rows[0].id);
  }
  const fixtures = knockout(teamIds);
  const idOf = new Map<string, string>();
  const key = (f: { stage: string; round: number; slot: number }) => `${f.stage}|${f.round}|${f.slot}`;
  for (const f of fixtures) {
    const x = await db.query("insert into tournament_matches (tournament_id, stage, round, slot, team_a, team_b) values ($1, $2, $3, $4, $5, $6) returning id", [tid, f.stage, f.round, f.slot, f.a, f.b]);
    idOf.set(key(f), x.rows[0].id);
  }
  for (const f of fixtures) if (f.feeds) await db.query("update tournament_matches set feeds_match_id = $1, feeds_side = $2 where id = $3", [idOf.get(key(f.feeds)), f.feeds.side, idOf.get(key(f))]);
  return { tid, games: fixtures.length };
}

test("Veranstalter-Sicht der Turnierseite (390 px): im Look, Kontrast und axe; die Druckseite bleibt hell", async ({ browser }) => {
  const spieler = welt?.players.spieler;
  expect(spieler, "Daten vorhanden").toBeTruthy();
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: "light" })).newPage();
  await devLogin(page, spieler!.email, spieler!.name);
  await page.waitForURL((url) => !url.pathname.startsWith("/anmelden"), { timeout: 60_000 });
  await page.goto(`/turniere/${turnierId}`);
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible({ timeout: 60_000 });
  await expect(page.locator("header a[href='/anmelden']"), "angemeldet").toHaveCount(0);
  await imLook(page, "Turnierseite (Veranstalter)");
  await bild(page, "turnierseite-veranstalter", 390);
  await axeMelden(page, test.info(), "look-seiten-turnierseite-veranstalter-390");
  const gemessen: Evaluated[] = [];
  await kontrastMessen(page, "turnierseite-veranstalter", 390, gemessen);
  kontrastAuswerten(gemessen, "Veranstalter Turnierseite 390 px");
  // Druckseite: bleibt wie bisher (keine Look-Hülle)
  await page.goto(`/turniere/${turnierId}/druck`);
  await expect(page.locator("main")).toBeVisible({ timeout: 60_000 });
  await expect(page.locator("[data-look]"), "die Druckseite steht nicht in der Look-Hülle").toHaveCount(0);
});

test("Angemeldeter Captain (390 px): Teamseite mit Einladungsfeld und Einstellungen und das eigene Profil im Look, axe", async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: "light" })).newPage();
  await devLogin(page, captainA, "Spieler lkseia");
  await page.waitForURL((url) => !url.pathname.startsWith("/anmelden"), { timeout: 60_000 }); // ohne Warten bliebe die Sitzung aus: die Bilder zeigten den Gast
  await page.goto(`/teams/${slugA}`);
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible({ timeout: 60_000 });
  await expect(page.locator("header a[href='/anmelden']"), "angemeldet: kein Anmelden-Knopf im Kopf").toHaveCount(0);
  await imLook(page, "Teamseite als Captain");
  await bild(page, "teamseite-captain", 390);
  // Tippflächen mindestens 44 px und der Titel der Team-Karte wird nicht abgeschnitten
  for (const [name, ziel] of [["Team verlassen", page.getByRole("button", { name: "Team verlassen" })], ["Logo hochladen", page.locator("label.btn", { hasText: "Logo hochladen" })]] as const) {
    if ((await ziel.count()) === 0) continue; // der Captain eines Teams mit einem Mitglied sieht nicht jede Aktion
    const kasten = await ziel.first().boundingBox();
    expect(kasten?.height ?? 0, `${name}: Tippfläche mindestens 44 px hoch`).toBeGreaterThanOrEqual(43.5);
  }
  const titel = await page.getByRole("heading", { level: 1 }).first().evaluate((el) => ({ abgeschnitten: el.scrollWidth > el.clientWidth + 1 }));
  expect(titel.abgeschnitten, "Teamname im Kopf nicht abgeschnitten (und nicht doppelt als Namenskarte)").toBe(false);
  await expect(page.getByTestId("team-card-name"), "keine zweite Namenskarte in der Teamfarbe").toHaveCount(0);
  await axeMelden(page, test.info(), "look-seiten-teamseite-captain-390");
  const gemessen: Evaluated[] = [];
  // 5b-1b: Statistik-Karten, Kaderzeilen mit 44-px-Tippfläche und Anzeige-Positionen, Torjäger nur wenn vorhanden
  // ohne Spiele und Ergebnisse keine Zahlen-Karten (die leere Ergebnisliste sagt es EINMAL), sonst vier Karten mit einer betonten Zahl
  if ((await page.getByTestId("lk-zahlen-statistik").count()) === 0) {
    await expect(page.getByTestId("lk-zahlen-kennzahlen"), "ohne Zahlen keine leeren Karten").toHaveCount(0);
  } else {
    expect(await page.locator("[data-testid='lk-zahlen-statistik'] .lk-teamzahl").count()).toBe(4);
    expect(await page.locator("[data-testid='lk-zahlen-statistik'] .lk-teamzahl-betont").count()).toBe(1);
  }
  await expect(page.getByTestId("roster")).toBeVisible();
  const zeilen = await page.locator("[data-testid='member'] .lk-kaderlink").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
  expect(zeilen.length, "Kaderzeilen im Look").toBeGreaterThan(0);
  for (const h of zeilen) expect(h, "Kaderzeile mindestens 44 px").toBeGreaterThanOrEqual(43.5);
  const positionen = await page.locator("[data-testid='player-row-position']").allTextContents();
  for (const t of positionen) expect(t, "Anzeige Tor/Sturm statt Torwart/Angriff").not.toMatch(/Torwart|Angriff/);
  await expect(page.getByText("Captain", { exact: true }).first(), "Captain-Pille in der Kaderzeile").toBeVisible();
  await kontrastMessen(page, "teamseite-captain", 390, gemessen);
  const id = await userIdByEmail(captainA);
  await page.goto(`/spieler/${id}`);
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible({ timeout: 60_000 });
  await imLook(page, "Profil");
  await bild(page, "profil", 390);
  await axeMelden(page, test.info(), "look-seiten-profil-390");
  await kontrastMessen(page, "profil", 390, gemessen);
  kontrastAuswerten(gemessen, "Captain 390 px");
});

for (const [breite, hoehe] of [[390, 844], [1440, 900]] as const) {
  test(`Reiche Daten bei ${breite} px: Teamseite mit Statistik, Form und Kader sowie ein gespieltes Spiel im Look (Kontrast, axe)`, async ({ browser }) => {
    const spiel = welt?.pages.find((p) => p.id === "gast-spiel-gespielt");
    expect(spiel, "gespieltes Spiel der reichen Daten vorhanden").toBeTruthy();
    const page = await (await browser.newContext({ viewport: { width: breite, height: hoehe }, colorScheme: "light" })).newPage();
    const gemessen: Evaluated[] = [];
    const pruefen = async (id: string) => {
      await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible({ timeout: 60_000 });
      await imLook(page, id);
      await bild(page, `reich-${id}`, breite);
      await axeMelden(page, test.info(), `look-seiten-reich-${id}-${breite}`);
      await kontrastMessen(page, id, breite, gemessen);
    };
    await page.goto(spiel!.path);
    await pruefen("spiel-gespielt");
    // beendetes Spiel: der Verbindungspunkt sagt nicht „Live“
    await expect(page.getByTitle("Live verbunden"), "bei beendetem Spiel steht Verbunden, nicht Live").toHaveText("● Verbunden", { timeout: 30_000 });
    // von der Spielseite zur Teamseite (Ergebnisse, Form, Kader, Statistik des Seeds)
    const team = await page.locator("a[href^='/teams/']").first().getAttribute("href");
    expect(team, "das Team ist auf der Spielseite verlinkt").toBeTruthy();
    await page.goto(team!);
    await pruefen("team");
    kontrastAuswerten(gemessen, `Reiche Daten ${breite} px`);
  });
}

test("Teamseite im Look (5b-1a): Kopf mit Rolle und genau einer Hauptaktion, Teamfarbe als Randakzent, Beitritts-Banner nur mit Parameter, Gast ohne Namen", async ({ browser }) => {
  const gemessen: Evaluated[] = [];
  // Gast
  const gast = await (await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: "light" })).newPage();
  await gast.goto(`/teams/${slugA}`);
  await expect(gast.getByTestId("team-kopf")).toBeVisible({ timeout: 60_000 });
  await imLook(gast, "Teamseite Gast");
  await expect(gast.getByTestId("team-rolle")).toHaveText("Gast");
  expect(await gast.locator("[data-testid='team-kopf'] .lk-btn-haupt").count(), "Gast: genau eine Hauptaktion").toBe(1);
  await expect(gast.getByTestId("team-beigetreten"), "ohne Parameter kein Banner").toHaveCount(0);
  await expect(gast.getByTestId("roster-guest")).toBeVisible(); // keine neuen Daten für Gäste
  await kontrastMessen(gast, "teamseite-gast", 390, gemessen);
  await bild(gast, "teamseite-gast-5b1a", 390);
  // Captain (auch Mitglied): Spiel anbieten als Hauptaktion, Einladen als Textlink, Banner mit Parameter
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: "light" })).newPage();
  await devLogin(page, captainA, "Spieler lkseia");
  await page.waitForURL((url) => !url.pathname.startsWith("/anmelden"), { timeout: 60_000 });
  await page.goto(`/teams/${slugA}?beigetreten=1`);
  await expect(page.getByTestId("team-kopf")).toBeVisible({ timeout: 60_000 });
  await imLook(page, "Teamseite Captain");
  await expect(page.getByTestId("team-rolle")).toHaveText("Du bist Captain");
  await expect(page.locator("[data-testid='page-action'] a")).toHaveText("Spiel anbieten");
  expect(await page.locator("[data-testid='team-kopf'] .lk-btn-haupt").count(), "Captain: genau eine Hauptaktion").toBe(1);
  await expect(page.getByRole("link", { name: "Mitspieler einladen" }).first()).toBeVisible();
  await expect(page.getByTestId("team-beigetreten")).toContainText("Du bist jetzt im Team");
  const rand = await page.locator("[data-testid='team-kopf'] .lk-teamrand").evaluate((e) => getComputedStyle(e).borderLeftWidth);
  expect(rand, "Teamfarbe als Randakzent").toBe("6px");
  await kontrastMessen(page, "teamseite-captain", 390, gemessen);
  await axeMelden(page, test.info(), "look-seiten-teamseite-captain-5b1a");
  await bild(page, "teamseite-captain-5b1a", 390);
  kontrastAuswerten(gemessen, "Teamseite Kopf");
});

test("Turnierseite im Look (5b-2a): Kopf mit Status und genau einer Hauptaktion je Rolle, Veranstalter-Bereich zugeklappt, Zweispalter am Desktop", async ({ browser }) => {
  const gemessen: Evaluated[] = [];
  // Gast: Anmelden und mitmachen als einzige Hauptaktion
  const gast = await (await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: "light" })).newPage();
  await gast.goto(`/turniere/${turnierId}`);
  await expect(gast.getByTestId("turnier-kopf")).toBeVisible({ timeout: 60_000 });
  await imLook(gast, "Turnierseite Gast");
  await expect(gast.getByTestId("page-action").getByRole("link")).toHaveText("Anmelden und mitmachen");
  expect(await gast.locator("[data-testid='turnier-kopf'] .lk-btn-haupt").count(), "Gast: genau eine Hauptaktion im Kopf").toBe(1);
  await kontrastMessen(gast, "turnierseite-gast", 390, gemessen);
  await bild(gast, "turnierseite-gast-5b2a", 390);
  // Veranstalter: Turnier verwalten als Hauptaktion, der Bereich ist zugeklappt
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: "light" })).newPage();
  await devLogin(page, welt!.players.spieler.email, "Veranstalter");
  await page.waitForURL((url) => !url.pathname.startsWith("/anmelden"), { timeout: 60_000 });
  await page.goto(`/turniere/${turnierId}`);
  await expect(page.getByTestId("turnier-kopf")).toBeVisible({ timeout: 60_000 });
  await imLook(page, "Turnierseite Veranstalter");
  await expect(page.getByTestId("page-action").getByRole("link")).toHaveText("Turnier verwalten");
  const box = page.getByTestId("organizer-box");
  await expect(box).toBeVisible();
  expect(await box.evaluate((e) => (e as HTMLDetailsElement).open), "Veranstalter-Bereich startet zugeklappt").toBe(false);
  // Zweispalter ab 1024 px: Kopf links, Teamliste rechts nebeneinander
  const kopf = await page.getByTestId("turnier-kopf").boundingBox();
  const lobby = await page.getByTestId("tournament-lobby").boundingBox();
  expect((lobby?.x ?? 0) > (kopf?.x ?? 0) + (kopf?.width ?? 0) - 2, "Teamliste rechts neben dem Kopf").toBe(true);
  expect(kopf?.width ?? 9999, "Kopf-Spalte nicht gestreckt").toBeLessThanOrEqual(420);
  const ablauf = page.locator("[data-testid='pricing-box'], [data-testid='free-flow']").first();
  if ((await ablauf.count()) > 0) {
    const ab = await ablauf.boundingBox();
    expect((ab?.x ?? 0) > (kopf?.x ?? 0) + (kopf?.width ?? 0) - 2, "Ablauf und Preis stehen in der rechten Spalte (Spalten ausgewogen)").toBe(true);
  }
  await expect(page.getByTestId("organizer-box").locator("summary")).toHaveText("Verwaltung"); // das Label steht nicht doppelt neben der Hauptaktion
  await kontrastMessen(page, "turnierseite-veranstalter", 1440, gemessen);
  await axeMelden(page, test.info(), "look-seiten-turnierseite-veranstalter-5b2a");
  await bild(page, "turnierseite-veranstalter-5b2a", 1440);
  // Captain mit Team (Anmeldung offen): das Anmeldeformular ist die Aktion; ein Kopf ohne zweite volle Primärfläche
  const cap = await (await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: "light" })).newPage();
  await devLogin(cap, captainA, "Spieler lkseia");
  await cap.waitForURL((url) => !url.pathname.startsWith("/anmelden"), { timeout: 60_000 });
  await cap.goto(`/turniere/${turnierId}`);
  await expect(cap.getByTestId("turnier-kopf")).toBeVisible({ timeout: 60_000 });
  // Fall A: Team noch nicht angemeldet: das Anmeldeformular IM Kopf ist die einzige volle Primärfläche (kein toter Kopf)
  await expect(cap.locator("[data-testid='turnier-kopf'] [data-testid='register-team']")).toBeVisible();
  expect(await cap.locator("[data-testid='turnier-kopf'] .lk-btn-haupt").count(), "Fall A: keine zweite Hauptaktion neben dem Formular").toBe(0);
  // Team noch zu klein (Team-Pflicht, T5-Nachtrag): statt des Knopfes die Karte mit den zwei Wegen, kein Fehler nach dem Klick
  await expect(cap.locator("[data-testid='turnier-kopf'] [data-testid='team-zu-klein']")).toContainText("Dein Team hat erst 1 von 4 Spielern.");
  await expect(cap.locator("[data-testid='register-team'] button[type='submit']")).toHaveCount(0);
  await kontrastMessen(cap, "turnierseite-captain", 390, gemessen);
  await bild(cap, "turnierseite-captain-vor-anmeldung-5b2b", 390);
  // zu kleines Team: die Karte mit klarem Text und zwei Wegen (statt eines Fehlerbildes), danach vier Spieler
  await bild(cap, "turnierseite-captain-kader-zu-klein-5b2b", 390);
  const teamIdA = await teamIdByName(nameA);
  for (const k of ["a", "b", "c"]) await addTeamMember(teamIdA, await seedUser(`lktm${k}`));
  await cap.reload();
  await expect(cap.getByTestId("register-team")).toBeVisible({ timeout: 60_000 });
  const fuellung = await cap.locator("[data-testid='register-team'] button[type='submit']").evaluate((e) => getComputedStyle(e).backgroundImage);
  expect(fuellung, "Fall A: Team anmelden ist die gefüllte Hauptaktion (Verlauf wie lk-btn-haupt)").toContain("gradient"); // jetzt, wo das Team komplett ist
  // Fall B: nach der Anmeldung ist die Hauptaktion „Kader ansehen“
  await clickReady(cap.locator("[data-testid='register-team'] button[type='submit']"));
  await expect(cap.getByTestId("page-action").getByRole("link")).toHaveText("Kader ansehen", { timeout: 60_000 });
  expect(await cap.locator("[data-testid='turnier-kopf'] .lk-btn-haupt").count(), "Fall B: genau eine Hauptaktion").toBe(1);
  await bild(cap, "turnierseite-captain-angemeldet-5b2b", 390);
  kontrastAuswerten(gemessen, "Turnierseite");
});

test("Angemeldeter Captain (390 und 1440 px): die /app-Unterseiten (Benachrichtigungen, Einstellungen, Team gründen, Turnier anlegen) im Look mit Kontrast und axe; mit Schalter AUS bleiben sie hell", async ({ browser }) => {
  const seiten: [string, string][] = [
    ["/app/benachrichtigungen", "benachrichtigungen"],
    ["/app/einstellungen", "einstellungen"],
    ["/app/teams/neu", "team-gruenden"],
    ["/app/turniere/neu", "turnier-anlegen"],
  ];
  const gemessen: Evaluated[] = [];
  for (const breite of [390, 1440]) {
    const page = await (await browser.newContext({ viewport: { width: breite, height: breite === 390 ? 844 : 900 }, colorScheme: "light" })).newPage();
    await devLogin(page, captainA, "Spieler lkseia");
    await page.waitForURL((url) => !url.pathname.startsWith("/anmelden"), { timeout: 60_000 });
    for (const [pfad, name] of seiten) {
      await page.goto(pfad);
      await expect(page.getByRole("heading", { level: 1 }).first(), `${name}: Überschrift`).toBeVisible({ timeout: 60_000 });
      await imLook(page, name);
      const klein = await page.locator("main summary, main button, main a.underline").evaluateAll((els) => els.filter((e) => e.getClientRects().length > 0 && e.getBoundingClientRect().height < 43.5).map((e) => (e.textContent ?? "").trim().slice(0, 30)));
      expect(klein, `${name}: Tippflächen mindestens 44 px`).toEqual([]);
      const haken = await page.locator("main input[type='checkbox']").evaluateAll((els) => els.map((e) => getComputedStyle(e).accentColor));
      for (const farbe of haken) expect(farbe, `${name}: Haken in der Akzentfarbe (nicht das native Blau)`).not.toBe("auto");
      const feld = page.locator("main input:not([type='checkbox']):not([type='radio']):not([type='hidden']):not([type='file']), main select, main textarea").first();
      if ((await feld.count()) > 0) {
        await feld.focus();
        await page.keyboard.press("Shift+Tab");
        await page.keyboard.press("Tab"); // Tastaturfokus, damit :focus-visible gilt
        expect(await feld.evaluate((e) => getComputedStyle(e).outlineWidth), `${name}: sichtbarer Fokusring`).toBe("3px");
      }
      await bild(page, `app-${name}`, breite);
      await axeMelden(page, test.info(), `look-seiten-app-${name}-${breite}`);
      await kontrastMessen(page, `app-${name}`, breite, gemessen);
    }
  }
  kontrastAuswerten(gemessen, "App-Unterseiten");

  await setPlatformSetting("look_start_enabled", false);
  try {
    const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: "light" })).newPage();
    await devLogin(page, captainA, "Spieler lkseia");
    await page.waitForURL((url) => !url.pathname.startsWith("/anmelden"), { timeout: 60_000 });
    for (const [pfad] of seiten) {
      await page.goto(pfad);
      await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible({ timeout: 60_000 });
      await expect(page.locator("[data-look], [data-testid='look-fuss']"), `${pfad}: kein Look`).toHaveCount(0);
      expect(helligkeit(await hintergrund(page)), `${pfad}: bleibt hell`).toBeGreaterThan(DUNKEL);
    }
  } finally {
    await setPlatformSetting("look_start_enabled", true);
  }
});

test("Turnierbaum im Look (5b-2c): bis 8 Teams kompakt, ab 9 Teams auf dem Handy eine Runde je Bildschirm mit Runden-Navigation, am Desktop alle Runden nebeneinander", async ({ browser }) => {
  const gemessen: Evaluated[] = [];
  for (const n of [8, 12]) {
    const { tid, games } = await baumTurnier(n);
    for (const breite of [390, 1440]) {
      const page = await (await browser.newContext({ viewport: { width: breite, height: breite === 390 ? 844 : 900 }, colorScheme: "light" })).newPage();
      await page.goto(`/turniere/${tid}`);
      await expect(page.getByTestId("bracket")).toBeVisible({ timeout: 60_000 });
      await imLook(page, `Baum ${n} Teams ${breite}`);
      await expect(page.getByTestId("tournament-match"), "jedes Spiel steht im Baum").toHaveCount(games);
      const spalten = page.locator(".lk-baum-spalten");
      const masse = await spalten.evaluate((e) => ({ breit: e.scrollWidth, sicht: e.clientWidth }));
      if (breite === 1440) {
        expect(masse.breit, "Desktop: alle Runden nebeneinander ohne seitliches Scrollen").toBeLessThanOrEqual(masse.sicht + 1);
        await expect(page.getByTestId("bracket-runden")).toBeHidden();
        expect(await page.locator(".lk-verb:visible").count(), "Desktop: Verbindungslinien").toBeGreaterThan(0);
        const linie = await page.locator(".lk-verb-rechts:visible").first().evaluate((e) => ({ dick: e.getBoundingClientRect().height, farbe: getComputedStyle(e).backgroundColor }));
        expect(linie.dick, "Verbindungslinien mindestens 2 px").toBeGreaterThanOrEqual(2);
        // Chrome liefert color-mix als color(srgb r g b / a): Kanäle 0..1 in Summe 0..765 umrechnen
        const kanaele = (/color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)/.exec(linie.farbe) ?? []).slice(1).map(Number);
        const summe = kanaele.length === 3 ? kanaele.reduce((x, y) => x + y * 255, 0) : (helligkeit(linie.farbe) ?? 0);
        expect(summe, "Verbindungslinien hell genug (nicht die Randfarbe)").toBeGreaterThan(300);
        const titelX = await page.locator(".lk-baum-titel").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().left));
        const breiteRunde = await page.locator("[data-testid='tournament-match']").first().evaluate((e) => e.getBoundingClientRect().width);
        for (let k = 1; k < titelX.length; k++) expect(titelX[k] - titelX[k - 1] - breiteRunde, "Abstand zwischen den Runden mindestens 40 px").toBeGreaterThanOrEqual(40);
        const baumBreite = await page.getByTestId("bracket").evaluate((e) => e.getBoundingClientRect().width);
        expect(baumBreite, "Desktop: der Baum steht über der vollen Breite, nicht in der halben Spalte").toBeGreaterThan(900);
      } else if (n > 8) {
        expect(masse.breit, "Handy, mehr als 8 Teams: wischbar (eine Runde je Bildschirm)").toBeGreaterThan(masse.sicht + 40);
        await expect(page.getByTestId("bracket-runden")).toBeVisible();
        await expect(page.getByTestId("bracket-hint"), "kein Wisch-Hinweis mehr (die Runden-Navigation ersetzt ihn)").toHaveCount(0);
        const erste = await page.locator(".lk-baum-runde").first().evaluate((e) => e.getBoundingClientRect().width);
        expect(erste, "eine Runde ist höchstens so breit wie der Bildschirm").toBeLessThanOrEqual(390);
        expect(erste, "eine Runde füllt die Breite (kein abgeschnittener Streifen der nächsten)").toBeGreaterThanOrEqual(masse.sicht - 2);
        for (const h of await page.locator(".lk-runden-nav a").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))) expect(h, "Runden-Link mindestens 44 px").toBeGreaterThanOrEqual(43.5);
      }
      if (n === 12) {
        await expect(page.getByText("Freilos").first(), "Freilose sind gekennzeichnet").toBeVisible();
        expect(await page.locator(".lk-baum-spiel [title]").count(), "volle Namen als Tooltip").toBeGreaterThan(0);
      }
      await kontrastMessen(page, `baum-${n}`, breite, gemessen);
      await bild(page, `turnierbaum-${n}-teams-5b2c`, breite);
    }
  }
  kontrastAuswerten(gemessen, "Turnierbaum");
});

test("Lobby im Look (L3): Kopf mit Titel, Status und Stand, genau eine Hauptaktion, Panels darunter unverändert; Gast und Captain, 390 und 1440 px", async ({ browser }) => {
  const gemessen: Evaluated[] = [];
  for (const breite of [390, 1440]) {
    const gast = await (await browser.newContext({ viewport: { width: breite, height: breite === 390 ? 844 : 900 }, colorScheme: "light" })).newPage();
    await gast.goto(`/lobby/${matchId}`);
    await expect(gast.getByTestId("lobby-kopf")).toBeVisible({ timeout: 60_000 });
    await imLook(gast, `Lobby Gast ${breite}`);
    await expect(gast.getByRole("heading", { level: 1 })).toHaveAttribute("aria-label", /gegen/);
    await expect(gast.getByTestId("match-status")).toBeVisible();
    await expect(gast.getByTestId("lobby-stand")).toBeVisible();
    expect(await gast.locator("[data-testid='lobby-stand'] .lk-btn-haupt").count(), "Gast: höchstens eine Hauptaktion in Dein Stand").toBeLessThanOrEqual(1);
    expect(await gast.locator("main .lk-btn-haupt:visible").count(), "genau eine Hauptaktion auf der Seite").toBeLessThanOrEqual(1);
    const gastKlein = await gast.locator("[data-lobbyseite]").evaluate((m) => [...m.querySelectorAll("p, li, label, span, a, dt, dd")].filter((e) => e.getClientRects().length > 0 && e.children.length === 0 && (e.textContent ?? "").trim().length > 0 && parseFloat(getComputedStyle(e).fontSize) < 13.95).map((e) => `${(e.textContent ?? "").trim().slice(0, 30)} ${getComputedStyle(e).fontSize}`));
    expect(gastKlein, "Lobby Gast: Kleintexte mindestens 14 px").toEqual([]);
    await kontrastMessen(gast, "lobby-gast", breite, gemessen);
    await bild(gast, "lobby-gast-l3", breite);
  }
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: "light" })).newPage();
  await devLogin(page, captainA, "Spieler lkseia");
  await page.waitForURL((url) => !url.pathname.startsWith("/anmelden"), { timeout: 60_000 });
  await page.goto(`/lobby/${matchId}`);
  await expect(page.getByTestId("lobby-kopf")).toBeVisible({ timeout: 60_000 });
  await imLook(page, "Lobby Captain");
  expect(await page.locator("main .lk-btn-haupt:visible").count(), "Captain: höchstens eine Hauptaktion").toBeLessThanOrEqual(1);
  const klein = await page.locator("main summary, main button, main a.underline").evaluateAll((els) => els.filter((e) => e.getClientRects().length > 0 && !e.closest("p, li") && e.getBoundingClientRect().height < 43.5).map((e) => (e.textContent ?? "").trim().slice(0, 30)));
  expect(klein, "Lobby: Tippflächen mindestens 44 px").toEqual([]);
  const capKlein = await page.locator("[data-lobbyseite]").evaluate((m) => [...m.querySelectorAll("p, li, label, span, a, dt, dd")].filter((e) => e.getClientRects().length > 0 && e.children.length === 0 && (e.textContent ?? "").trim().length > 0 && parseFloat(getComputedStyle(e).fontSize) < 13.95).map((e) => `${(e.textContent ?? "").trim().slice(0, 30)} ${getComputedStyle(e).fontSize}`));
  expect(capKlein, "Lobby Captain: Kleintexte mindestens 14 px").toEqual([]);
  await kontrastMessen(page, "lobby-captain", 390, gemessen);
  await axeMelden(page, test.info(), "look-seiten-lobby-captain-l3");
  await bild(page, "lobby-captain-l3", 390);
  kontrastAuswerten(gemessen, "Lobby");
});

test("Team gründen im Look (L4a): Kopf, Karte mit dem bestehenden Formular, eine Hauptaktion, Rückweg; echte Gründung; 390 und 1440 px", async ({ browser }) => {
  const gemessen: Evaluated[] = [];
  for (const breite of [390, 1440]) {
    const page = await (await browser.newContext({ viewport: { width: breite, height: breite === 390 ? 844 : 900 }, colorScheme: "light" })).newPage();
    await devLogin(page, captainA, "Spieler lkseia");
    await page.waitForURL((url) => !url.pathname.startsWith("/anmelden"), { timeout: 60_000 });
    await page.goto("/app/teams/neu?next=%2Fapp");
    await expect(page.getByTestId("team-gruenden-kopf")).toBeVisible({ timeout: 60_000 });
    await imLook(page, `Team gründen ${breite}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Team gründen");
    await expect(page.getByTestId("team-gruenden-zurueck")).toHaveAttribute("href", "/app");
    await expect(page.getByTestId("team-gruenden-karte").getByLabel("Teamname")).toBeVisible();
    expect(await page.locator("main .btn-primary:visible").count(), "genau eine gefüllte Hauptaktion (der Knopf im Formular)").toBe(1);
    const klein = await page.locator("main summary, main button, main a, main select, main input").evaluateAll((els) => els.filter((e) => e.getClientRects().length > 0 && !e.closest("p, li") && e.getBoundingClientRect().height < 43.5).map((e) => (e.textContent ?? e.getAttribute("name") ?? "").trim().slice(0, 30)));
    expect(klein, "Tippflächen mindestens 44 px").toEqual([]);
    await kontrastMessen(page, `team-gruenden-${breite}`, breite, gemessen);
    await axeMelden(page, test.info(), `look-seiten-team-gruenden-${breite}`);
    await bild(page, "team-gruenden-l4a", breite);
    if (breite === 390) {
      await page.getByLabel("Teamname").fill(`Look Gruendung ${run}`);
      await page.getByLabel("Stadt").selectOption("Essen");
      await clickReady(page.getByTestId("team-gruenden-karte").getByRole("button", { name: "Team gründen" }));
      await expect(page).not.toHaveURL(/\/app\/teams\/neu/,{ timeout: 60_000 });
    }
  }
  kontrastAuswerten(gemessen, "Team gründen");
});

test("Einstellungen im Look (L4b): Kopf, Abschnitte als Karten, Formulare unverändert, Konto löschen aufklappbar; 390 und 1440 px", async ({ browser }) => {
  const gemessen: Evaluated[] = [];
  for (const breite of [390, 1440]) {
    const page = await (await browser.newContext({ viewport: { width: breite, height: breite === 390 ? 844 : 900 }, colorScheme: "light" })).newPage();
    await devLogin(page, captainA, "Spieler lkseia");
    await page.waitForURL((url) => !url.pathname.startsWith("/anmelden"), { timeout: 60_000 });
    await page.goto("/app/einstellungen");
    await expect(page.getByTestId("einstellungen-kopf")).toBeVisible({ timeout: 60_000 });
    await imLook(page, `Einstellungen ${breite}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Einstellungen");
    // Übersicht: je Bereich ein Link; die Formulare liegen auf den Unterseiten (T7)
    for (const titel of ["Profil", "Benachrichtigungen", "Meine Daten", "Konto löschen"]) await expect(page.getByRole("main").getByRole("link", { name: new RegExp(`^${titel}`) })).toBeVisible();
    await bild(page, "einstellungen-uebersicht", breite);
    await page.goto("/app/einstellungen/profil");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Profil");
    await imLook(page, `Einstellungen Profil ${breite}`);
    await expect(page.getByLabel("Name", { exact: true }).first()).toBeVisible(); // das bestehende Profilformular
    await expect(page.getByTestId("einstellungen-profil-link")).toHaveAttribute("href", /\/spieler\//);
    await expect(page.getByTestId("einstellungen-zurueck")).toHaveAttribute("href", "/app/einstellungen");
    const klein = await page.locator("main summary, main button, main a.underline").evaluateAll((els) => els.filter((e) => e.getClientRects().length > 0 && !e.closest("p, li") && e.getBoundingClientRect().height < 43.5).map((e) => (e.textContent ?? "").trim().slice(0, 30)));
    expect(klein, "Tippflächen mindestens 44 px").toEqual([]);
    const zuKlein = await page.locator("[data-einstellungen]").evaluate((m) => [...m.querySelectorAll("p, li, label, span, summary, legend, h3")].filter((e) => e.getClientRects().length > 0 && e.children.length === 0 && (e.textContent ?? "").trim().length > 0 && parseFloat(getComputedStyle(e).fontSize) < 13.95).map((e) => `${(e.textContent ?? "").trim().slice(0, 30)} ${getComputedStyle(e).fontSize}`));
    expect(zuKlein, "Kleintexte mindestens 14 px").toEqual([]);
    const abgeschnitten = await page.locator("main select, main input.field").evaluateAll((els) => els.filter((e) => e.getClientRects().length > 0 && e.getBoundingClientRect().width < 150).map((e) => e.id));
    expect(abgeschnitten, "Felder nicht schmaler als 150 px").toEqual([]);
    const tippflaeche = await page.locator("main label:has(input[type=checkbox]), main label:has(input[type=radio])").evaluateAll((els) => els.filter((e) => e.getClientRects().length > 0 && e.getBoundingClientRect().height < 43.5).map((e) => (e.textContent ?? "").trim().slice(0, 30)));
    expect(tippflaeche, "Checkbox/Radio-Zeilen mindestens 44 px").toEqual([]);
    {
      const gefuellt = await gefuellteFlaechen(page);
      expect(gefuellt, `Einstellungen ${breite}: höchstens eine gefüllte Primärfläche: ${gefuellt.join(" | ")}`).toHaveLength(Math.min(gefuellt.length, 1));
    }
    await kontrastMessen(page, `einstellungen-${breite}`, breite, gemessen);
    await axeMelden(page, test.info(), `look-seiten-einstellungen-${breite}`);
    await bild(page, "einstellungen-l4b", breite);
    await page.goto("/app/einstellungen/konto-loeschen");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Konto löschen");
    await expect(page.getByLabel(/Tippe LÖSCHEN/)).toBeVisible();
    await bild(page, "einstellungen-konto-l4b", breite);
  }
  kontrastAuswerten(gemessen, "Einstellungen");
});

test("Halle Kalender im Look (L6): Kopf mit Rückweg, Öffnungs- und Sperrzeiten als Karten, Formulare unverändert; 390 und 1440 px", async ({ browser }) => {
  const gemessen: Evaluated[] = [];
  const bossId = await seedUser("lkhalle", "Spieler lkhalle");
  // Halle inaktiv anlegen (kein Hallen-Pool-Eintrag) und am Ende samt Zugang löschen, wie halle-kalender.spec.ts
  const [v] = await query<{ id: string }>("insert into venues (name, city, is_partner, active) values ($1, 'Essen', true, false) returning id", [`E2E Look Kalenderhalle ${run}`]);
  await query("insert into venue_access (venue_id, user_id, status, assigned_at) values ($1, $2, 'active', now())", [v.id, bossId]);
  try {
    for (const breite of [390, 1440]) {
      const page = await (await browser.newContext({ viewport: { width: breite, height: breite === 390 ? 844 : 900 }, colorScheme: "light" })).newPage();
      await devLogin(page, `lkhalle-${run}@test.local`, "Spieler lkhalle");
      await page.waitForURL((url) => !url.pathname.startsWith("/anmelden"), { timeout: 60_000 });
      await page.goto("/halle/kalender");
      await expect(page.getByTestId("kalender-kopf")).toBeVisible({ timeout: 60_000 });
      await imLook(page, `Halle Kalender ${breite}`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Öffnungszeiten und Sperrzeiten");
      await expect(page.getByTestId("kalender-rueckweg")).toHaveAttribute("href", "/halle");
      for (const titel of ["Öffnungszeiten", "Sperrzeiten"]) await expect(page.getByRole("heading", { level: 3, name: titel })).toBeVisible();
      await expect(page.getByTestId("auf-anfrage")).toBeVisible(); // Text unverändert
      await expect(page.locator(`#open-${v.id}-1`)).toBeVisible(); // das bestehende Formular
      const zuKlein = await page.locator("[data-testid='kalender-kopf'] ~ div").evaluateAll((els) => els.flatMap((m) => [...m.querySelectorAll("p, li, label, span, legend")]).filter((e) => e.getClientRects().length > 0 && e.children.length === 0 && (e.textContent ?? "").trim().length > 0 && parseFloat(getComputedStyle(e).fontSize) < 13.95).map((e) => `${(e.textContent ?? "").trim().slice(0, 30)} ${getComputedStyle(e).fontSize}`));
      expect(zuKlein, "Kleintexte mindestens 14 px").toEqual([]);
      const klein = await page.locator("main label:has(input[type=checkbox]), main button, main a.lk-textlink").evaluateAll((els) => els.filter((e) => e.getClientRects().length > 0 && e.getBoundingClientRect().height < 43.5).map((e) => (e.textContent ?? "").trim().slice(0, 30)));
      expect(klein, "Tippflächen mindestens 44 px").toEqual([]);
      {
        const gefuellt = await gefuellteFlaechen(page);
        expect(gefuellt, `Halle Kalender ${breite}: höchstens eine gefüllte Primärfläche: ${gefuellt.join(" | ")}`).toHaveLength(Math.min(gefuellt.length, 1));
      }
      await kontrastMessen(page, `halle-kalender-${breite}`, breite, gemessen);
      await axeMelden(page, test.info(), `look-seiten-halle-kalender-${breite}`);
      await bild(page, "halle-kalender-l6", breite);
    }
    kontrastAuswerten(gemessen, "Halle Kalender");
  } finally {
    await query("delete from venue_access where venue_id = $1", [v.id]);
    await query("delete from venues where id = $1", [v.id]);
  }
});

test("Listen im Look (L4c): Spieler, Teams und Livescore mit Kopf, Zeilen als Karten, Suche unverändert; 390 und 1440 px", async ({ browser }) => {
  const gemessen: Evaluated[] = [];
  const listen: [string, string, string][] = [
    ["/spieler", "Spieler", "spieler"],
    ["/teams", "Teams", "teams"],
    ["/spiele", "Livescore", "livescore"],
    ["/rangliste", "Rangliste", "rangliste"],
    ["/mitspieler", "Mitspieler gesucht", "mitspieler"],
    ["/ligen", "Ligen", "ligen"],
    ["/profitag", "Profi-Tag", "profitag"],
  ];
  for (const breite of [390, 1440]) {
    const page = await (await browser.newContext({ viewport: { width: breite, height: breite === 390 ? 844 : 900 }, colorScheme: "light" })).newPage();
    await devLogin(page, captainA, "Spieler lkseia");
    await page.waitForURL((url) => !url.pathname.startsWith("/anmelden"), { timeout: 60_000 });
    for (const [pfad, titel, name] of listen) {
      await page.goto(pfad);
      await expect(page.getByTestId("listen-kopf")).toBeVisible({ timeout: 60_000 });
      await imLook(page, `Liste ${name} ${breite}`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(titel);
      if (["spieler", "teams", "mitspieler"].includes(name)) await expect(page.getByRole("search")).toBeVisible(); // die bestehende Suche
      if (["spieler", "teams", "livescore"].includes(name)) {
        const zeilen = page.locator("[data-liste] .lk-zeile");
        expect(await zeilen.count(), `${name}: mindestens eine Zeile (Testdaten)`).toBeGreaterThan(0);
        const niedrig = await zeilen.evaluateAll((els) => els.filter((e) => e.getBoundingClientRect().height < 55.5).length);
        expect(niedrig, `${name}: Zeilen mindestens 56 px (ganze Zeile tippbar)`).toBe(0);
      }
      const zuKlein = await page.locator("[data-liste]").evaluate((m) => [...m.querySelectorAll("p, li, label, span, a")].filter((e) => e.getClientRects().length > 0 && e.children.length === 0 && (e.textContent ?? "").trim().length > 0 && parseFloat(getComputedStyle(e).fontSize) < 13.95).map((e) => `${(e.textContent ?? "").trim().slice(0, 30)} ${getComputedStyle(e).fontSize}`));
      expect(zuKlein, `${name}: Kleintexte mindestens 14 px`).toEqual([]);
      await kontrastMessen(page, `liste-${name}`, breite, gemessen);
      await axeMelden(page, test.info(), `look-seiten-liste-${name}-${breite}`);
      await bild(page, `liste-${name}-l4c`, breite);
    }
  }
  kontrastAuswerten(gemessen, "Listen");
});

test("Halle Übersicht, Mitarbeiter und Anfragen im Look (L6b): Kopf, Inhalte unverändert, Kleintexte, Tippflächen; 390 und 1440 px", async ({ browser }) => {
  const gemessen: Evaluated[] = [];
  const bossId = await seedUser("lkhalle2", "Spieler lkhalle2");
  const [v] = await query<{ id: string }>("insert into venues (name, city, is_partner, active) values ($1, 'Essen', true, false) returning id", [`E2E Look Halle ${run}`]);
  await query("insert into venue_access (venue_id, user_id, status, assigned_at) values ($1, $2, 'active', now())", [v.id, bossId]);
  const seitenListe: [string, string, string][] = [
    ["/halle", "Meine Halle", "uebersicht"],
    ["/halle/mitarbeiter", "Mitarbeiter", "mitarbeiter"],
    ["/halle/anfragen", "Halle anmelden", "anfragen"],
  ];
  try {
    for (const breite of [390, 1440]) {
      const page = await (await browser.newContext({ viewport: { width: breite, height: breite === 390 ? 844 : 900 }, colorScheme: "light" })).newPage();
      await devLogin(page, `lkhalle2-${run}@test.local`, "Spieler lkhalle2");
      await page.waitForURL((url) => !url.pathname.startsWith("/anmelden"), { timeout: 60_000 });
      for (const [pfad, titel, name] of seitenListe) {
        await page.goto(pfad);
        await expect(page.getByTestId("halle-kopf")).toBeVisible({ timeout: 60_000 });
        await imLook(page, `Halle ${name} ${breite}`);
        await expect(page.getByRole("heading", { level: 1 })).toHaveText(titel);
        const zuKlein = await page.locator("[data-halle]").evaluate((m) => [...m.querySelectorAll("p, li, label, span, a, legend")].filter((e) => e.getClientRects().length > 0 && e.children.length === 0 && (e.textContent ?? "").trim().length > 0 && parseFloat(getComputedStyle(e).fontSize) < 13.95).map((e) => `${(e.textContent ?? "").trim().slice(0, 30)} ${getComputedStyle(e).fontSize}`));
        expect(zuKlein, `${name}: Kleintexte mindestens 14 px`).toEqual([]);
        const klein = await page.locator("[data-halle] a.underline, [data-halle] summary, [data-halle] button").evaluateAll((els) => els.filter((e) => e.getClientRects().length > 0 && !e.closest("p:not(.flex)") && !(e.tagName === "A" && e.closest("p, span")) && e.getBoundingClientRect().height < 43.5).map((e) => `${e.tagName.toLowerCase()} "${(e.textContent ?? "").trim().slice(0, 30)}" ${Math.round(e.getBoundingClientRect().height)}px in ${(e.parentElement?.tagName ?? "").toLowerCase()}.${(e.parentElement?.className ?? "").toString().slice(0, 40)}`));
        // Textlinks mitten im Satz (in p oder span) sind nach WCAG 2.5.8 vom Mindestmaß ausgenommen (Satzlink); alle Knöpfe, Aufklapper und freistehenden Links bleiben bei 44 px. Die Fundstelle steht im Fehlertext (Tag, Text, Höhe, Elternelement).
        expect(klein, `${name}: Tippflächen mindestens 44 px`).toEqual([]);
        {
          const gefuellt = await gefuellteFlaechen(page);
          expect(gefuellt, `Halle ${name} ${breite}: höchstens eine gefüllte Primärfläche: ${gefuellt.join(" | ")}`).toHaveLength(Math.min(gefuellt.length, 1));
        }
        await kontrastMessen(page, `halle-${name}`, breite, gemessen);
        await axeMelden(page, test.info(), `look-seiten-halle-${name}-${breite}`);
        await bild(page, `halle-${name}-l6b`, breite);
      }
    }
    kontrastAuswerten(gemessen, "Halle Seiten");
  } finally {
    await query("delete from venue_access where venue_id = $1", [v.id]);
    await query("delete from venues where id = $1", [v.id]);
  }
});

test("Spiel-Detail und Spielerprofil im Look (L7b): Gestaltung per Attribut, Inhalt unverändert; Captain und Gast, 390 und 1440 px", async ({ browser }) => {
  const gemessen: Evaluated[] = [];
  const captainId = await userIdByEmail(captainA);
  const klein = (sel: string) => `${sel}`;
  for (const breite of [390, 1440]) {
    const hoehe = breite === 390 ? 844 : 900;
    const gast = await (await browser.newContext({ viewport: { width: breite, height: hoehe }, colorScheme: "light" })).newPage();
    await gast.goto(`/spiele/${matchId}`);
    await expect(gast.locator("[data-spielseite]")).toBeVisible({ timeout: 60_000 });
    await imLook(gast, `Spiel Gast ${breite}`);
    await expect(gast.getByRole("heading", { level: 1 })).toHaveText(/gegen/);
    await kontrastMessen(gast, "spiel-gast", breite, gemessen);
    await bild(gast, "spiel-gast-l7b", breite);
    const page = await (await browser.newContext({ viewport: { width: breite, height: hoehe }, colorScheme: "light" })).newPage();
    await devLogin(page, captainA, "Spieler lkseia");
    await page.waitForURL((url) => !url.pathname.startsWith("/anmelden"), { timeout: 60_000 });
    for (const [pfad, sel, name] of [
      [`/spiele/${matchId}`, "[data-spielseite]", "spiel"],
      [`/spieler/${captainId}`, "[data-spielerseite]", "spieler"],
    ] as [string, string, string][]) {
      await page.goto(pfad);
      await expect(page.locator(sel)).toBeVisible({ timeout: 60_000 });
      await imLook(page, `${name} ${breite}`);
      const zuKlein = await page.locator(sel).evaluate((m) => [...m.querySelectorAll("p, li, label, span, a, dt, dd, summary")].filter((e) => e.getClientRects().length > 0 && e.children.length === 0 && (e.textContent ?? "").trim().length > 0 && parseFloat(getComputedStyle(e).fontSize) < 13.95).map((e) => `${(e.textContent ?? "").trim().slice(0, 30)} ${getComputedStyle(e).fontSize}`));
      expect(zuKlein, `${klein(name)}: Kleintexte mindestens 14 px`).toEqual([]);
      if (name === "spiel") {
        const niedrig = await page.locator("[data-spielseite] button").evaluateAll((els) => els.filter((e) => e.getClientRects().length > 0 && e.getBoundingClientRect().height < 43.5).map((e) => `${(e.textContent ?? "").trim().slice(0, 20)} ${Math.round(e.getBoundingClientRect().height)}px`));
        expect(niedrig, "Spiel-Detail: alle Knöpfe mindestens 44 px (Gelb/Rot)").toEqual([]);
        const gefuellt = await gefuellteFlaechen(page);
        expect(gefuellt, `Spiel-Detail: höchstens eine gefüllte Primärfläche: ${gefuellt.join(" | ")}`).toHaveLength(Math.min(gefuellt.length, 1));
      }
      await kontrastMessen(page, `${name}-captain`, breite, gemessen);
      await axeMelden(page, test.info(), `look-seiten-${name}-detail-${breite}`);
      await bild(page, `${name}-captain-l7b`, breite);
    }
  }
  kontrastAuswerten(gemessen, "Spiel-Detail und Spielerprofil");
});

test("Mitteilungen und Lobby-Übersicht im Look (L8): Kopf und Karten bzw. Gestaltung per Attribut; 390 und 1440 px", async ({ browser }) => {
  const gemessen: Evaluated[] = [];
  // offene Warteschlange des Teams A (Seed), am Ende gelöscht
  const teamA = await teamIdByName(nameA);
  const captainId = await userIdByEmail(captainA);
  const von = new Date(Date.now() + 3 * 86_400_000);
  von.setUTCHours(17, 0, 0, 0);
  const bis = new Date(von.getTime() + 3 * 3_600_000);
  const [queue] = await query<{ id: string }>("insert into matchmaking_queue (team_id, created_by, city, duration_min, windows, note, expires_at) values ($1, $2, 'Essen', 60, $3::jsonb, 'Wir spielen gern abends', now() + interval '2 days') returning id", [teamA, captainId, JSON.stringify([{ from: von.toISOString(), to: bis.toISOString() }])]);
  try {
  for (const breite of [390, 1440]) {
    const page = await (await browser.newContext({ viewport: { width: breite, height: breite === 390 ? 844 : 900 }, colorScheme: "light" })).newPage();
    await devLogin(page, captainA, "Spieler lkseia");
    await page.waitForURL((url) => !url.pathname.startsWith("/anmelden"), { timeout: 60_000 });
    for (const [pfad, sel, name] of [
      ["/app/benachrichtigungen", "[data-liste]", "mitteilungen"],
      [`/lobby/offen/${queue.id}`, "[data-lobbyseite]", "lobby-offen"],
      [`/lobby/${matchIdFrisch}/uebersicht`, "[data-lobbyseite]", "lobby-uebersicht"],
    ] as [string, string, string][]) {
      await page.goto(pfad);
      await expect(page.locator(sel)).toBeVisible({ timeout: 60_000 });
      // Die feste Leiste am Handy entscheidet erst nach der Hydration, ob sie steht (davor zeigt der Server Leiste UND echten Knopf): erst dann messen
      const marke = page.getByTestId("lobby-leiste-marke");
      if ((await marke.count()) > 0) await expect(marke).toHaveAttribute("data-hauptknoepfe", /^[0-9]+$/, { timeout: 60_000 });
      await imLook(page, `${name} ${breite}`);
      const zuKlein = await page.locator(sel).evaluate((m) => [...m.querySelectorAll("p, li, label, span, a, dt, dd, summary")].filter((e) => e.getClientRects().length > 0 && e.children.length === 0 && (e.textContent ?? "").trim().length > 0 && parseFloat(getComputedStyle(e).fontSize) < 13.95).map((e) => `${(e.textContent ?? "").trim().slice(0, 30)} ${getComputedStyle(e).fontSize}`));
      expect(zuKlein, `${name}: Kleintexte mindestens 14 px`).toEqual([]);
      await kontrastMessen(page, `${name}`, breite, gemessen);
      await axeMelden(page, test.info(), `look-seiten-${name}-${breite}`);
      if (name !== "mitteilungen") {
        const gefuellt = await gefuellteFlaechen(page, name === "lobby-uebersicht"); // Übersicht: nur was im Fenster liegt (Leiste zählt mit)
        expect(gefuellt, `${name} ${breite}: höchstens eine gefüllte Primärfläche (inkl. Kopf und Navigation): ${gefuellt.join(" | ")}`).toHaveLength(Math.min(gefuellt.length, 1));
      }
      await bild(page, `${name}-l8`, breite);
    }
  }
  kontrastAuswerten(gemessen, "Mitteilungen und Lobby-Übersicht");
  } finally {
    await query("delete from matchmaking_queue where id = $1", [queue.id]);
  }
});

test("Spiel suchen im Look (L7a): /suche und /suche/[id] als Gast und Captain; Kopf, Auswahlblock, Filter, eine gefüllte Fläche; 390 und 1440 px", async ({ browser }) => {
  const gemessen: Evaluated[] = [];
  const teamA = await teamIdByName(nameA);
  const [anfrage] = await query<{ id: string }>("insert into match_requests (team_id, city, starts_at) values ($1, 'Essen', now() + interval '2 day') returning id", [teamA]);
  try {
    for (const breite of [390, 1440]) {
      const hoehe = breite === 390 ? 844 : 900;
      const gast = await (await browser.newContext({ viewport: { width: breite, height: hoehe }, colorScheme: "light" })).newPage();
      const captain = await (await browser.newContext({ viewport: { width: breite, height: hoehe }, colorScheme: "light" })).newPage();
      await devLogin(captain, captainA, "Spieler lkseia");
      await captain.waitForURL((url) => !url.pathname.startsWith("/anmelden"), { timeout: 60_000 });
      for (const [seite, rolle] of [[gast, "gast"], [captain, "captain"]] as [Page, string][]) {
        for (const [pfad, name] of [["/suche", "suche"], [`/suche/${anfrage.id}`, "suche-detail"]] as [string, string][]) {
          await seite.goto(pfad);
          await expect(seite.locator("[data-suche]")).toBeVisible({ timeout: 60_000 });
          await imLook(seite, `${name} ${rolle} ${breite}`);
          if (name === "suche") {
            await expect(seite.getByTestId("search-modes")).toBeVisible();
            await expect(seite.getByTestId("search-mode-team")).toBeVisible();
            await expect(seite.locator("#offen")).toBeVisible();
            await expect(seite.getByRole("heading", { level: 1 })).toContainText("Offene Spiele");
          }
          const zuKlein = await seite.locator("[data-suche]").evaluate((m) => [...m.querySelectorAll("p, li, label, span, a, dt, dd, summary")].filter((e) => e.getClientRects().length > 0 && e.children.length === 0 && (e.textContent ?? "").trim().length > 0 && parseFloat(getComputedStyle(e).fontSize) < 13.95).map((e) => `${(e.textContent ?? "").trim().slice(0, 30)} ${getComputedStyle(e).fontSize}`));
          expect(zuKlein, `${name} ${rolle}: Kleintexte mindestens 14 px`).toEqual([]);
          const gefuellt = await gefuellteFlaechen(seite);
          expect(gefuellt, `${name} ${rolle} ${breite}: höchstens eine gefüllte Primärfläche: ${gefuellt.join(" | ")}`).toHaveLength(Math.min(gefuellt.length, 1));
          expect(await seite.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `${name}: kein seitliches Scrollen`).toBe(true);
          await kontrastMessen(seite, `${name}-${rolle}`, breite, gemessen);
          await axeMelden(seite, test.info(), `look-seiten-${name}-${rolle}-${breite}`);
          await bild(seite, `${name}-${rolle}-l7a`, breite);
        }
      }
    }
    kontrastAuswerten(gemessen, "Spiel suchen");
  } finally {
    await query("delete from match_requests where id = $1", [anfrage.id]);
  }
});

test("Reiche Daten als angemeldeter Spieler (390 px): Teamseite mit Kader, Kommentaren und Aktionen im Look", async ({ browser }) => {
  const spieler = welt?.players.spieler;
  const seite = welt?.pages.find((p) => p.id === "spieler-spiel-gespielt");
  expect(spieler && seite, "Daten vorhanden").toBeTruthy();
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: "light" })).newPage();
  await devLogin(page, spieler!.email, spieler!.name);
  await page.waitForURL((url) => !url.pathname.startsWith("/anmelden"), { timeout: 60_000 });
  await page.goto(seite!.path);
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible({ timeout: 60_000 });
  const team = await page.locator("a[href^='/teams/']").first().getAttribute("href");
  expect(team, "das Team ist auf der Spielseite verlinkt").toBeTruthy();
  await page.goto(team!);
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible({ timeout: 60_000 });
  await imLook(page, "Teamseite (Spieler)");
  await bild(page, "reich-spieler-team", 390);
  const kreide = page.locator('[data-testid="player-card-tier"][data-tier="kreide"]');
  if ((await kreide.count()) > 0) {
    const farbe = await kreide.first().evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(helligkeit(farbe) ?? 999, "Kreide-Chip in der dunklen Haut (nicht hellgrau)").toBeLessThan(DUNKEL + 120);
  }
  const namen = await page.getByTestId("player-row-name").evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => (e.textContent ?? "").trim()));
  expect(namen, "Namen in der Kaderzeile werden nicht gekürzt").toEqual([]);
  const meldeKnoepfe = await page.getByRole("button", { name: "Melden", exact: true }).all();
  expect(meldeKnoepfe.length, "die Kommentare des Gegners tragen den Knopf Melden").toBeGreaterThan(0);
  for (const melden of meldeKnoepfe) {
    expect((await melden.boundingBox())?.height ?? 0, "Melden: Tippfläche mindestens 44 px").toBeGreaterThanOrEqual(43.5);
  }
  const form = page.getByTestId("form");
  if ((await form.count()) > 0) expect((await form.first().locator("span").first().boundingBox())?.width ?? 0, "Form-Chips groß genug").toBeGreaterThanOrEqual(27);
  await axeMelden(page, test.info(), "look-seiten-reich-spieler-team-390");
  const gemessen: Evaluated[] = [];
  await kontrastMessen(page, "spieler-team", 390, gemessen);
  kontrastAuswerten(gemessen, "Spieler Teamseite 390 px");
});

test("Erstnutzer: Beitritt über die Einladung führt auf eine dunkle Teamseite (kein Stilbruch nach dem Beitreten)", async ({ browser }) => {
  const teamId = await teamIdByName(nameA);
  const token = randomBytes(16).toString("base64url");
  await query("insert into invites (token, team_id, created_by, expires_at) values ($1, $2, $3, now() + interval '7 days')", [token, teamId, await userIdByEmail(captainA)]);
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: "light" })).newPage();
  await newUserLook(page, "lkseineu"); // Anmelden und Willkommen im Look
  await page.goto(`/einladung/${token}`);
  await clickReady(page.getByRole("button", { name: "Team beitreten" }));
  await expect(page).toHaveURL(new RegExp(`/teams/${slugA}$`), { timeout: 60_000 });
  await imLook(page, "Teamseite nach dem Beitritt");
  const verlassen = page.getByRole("button", { name: "Team verlassen" });
  if ((await verlassen.count()) > 0) expect((await verlassen.first().boundingBox())?.height ?? 0, "Team verlassen nach dem Beitritt: Tippfläche mindestens 44 px").toBeGreaterThanOrEqual(43.5);
  await bild(page, "teamseite-nach-beitritt", 390);
});

test("Schalter AUS: Teamseite und Spielerliste bleiben im bisherigen Aussehen", async ({ browser }) => {
  await setPlatformSetting("look_start_enabled", false);
  try {
    const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: "light" })).newPage();
    for (const pfad of [`/teams/${slugA}`, "/spieler", "/teams", "/turniere", `/turniere/${turnierId}`, "/rangliste"]) {
      await page.goto(pfad);
      await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible({ timeout: 60_000 });
      await expect(page.locator("[data-look], [data-testid='look-fuss']"), `${pfad}: kein Look`).toHaveCount(0);
      expect(helligkeit(await hintergrund(page)), `${pfad}: bleibt hell`).toBeGreaterThan(DUNKEL);
    }
  } finally {
    await setPlatformSetting("look_start_enabled", true);
  }
});

test("Hilfe im Look auf Englisch und Deutsch (Sprachumschalter, Fußzeile): Lesebreite, Kleintexte, kein seitliches Scrollen, axe, Kontrast", async ({ browser }) => {
  const gemessen: Evaluated[] = [];
  const base = e2eBaseUrl();
  for (const sprache of ["en", "de"] as const) {
    for (const breite of [390, 1440]) {
      const context = await browser.newContext({ viewport: { width: breite, height: breite === 390 ? 844 : 900 }, colorScheme: "light" });
      await context.addCookies([{ name: "socaz_locale", value: sprache, url: base }]);
      const page = await context.newPage();
      const was = `Hilfe ${sprache} ${breite} px`;
      await page.goto("/hilfe");
      await expect(page.locator("[data-lesetext]")).toBeVisible({ timeout: 60_000 });
      await expect(page.locator("html"), `${was}: Sprache gesetzt`).toHaveAttribute("lang", sprache);
      expect(helligkeit(await hintergrund(page)), `${was}: dunkel`).toBeLessThan(DUNKEL);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `${was}: kein seitliches Scrollen`).toBe(true);
      expect(await page.locator("[data-lesetext]").first().evaluate((e) => e.getBoundingClientRect().width), `${was}: Lesebreite`).toBeLessThanOrEqual(760);
      const klein = await page.locator("main").evaluate((m) => [...m.querySelectorAll("p, li, a, span, summary, dt, dd")].filter((e) => e.getClientRects().length > 0 && e.children.length === 0 && (e.textContent ?? "").trim().length > 0 && parseFloat(getComputedStyle(e).fontSize) < 13.95).map((e) => `${(e.textContent ?? "").trim().slice(0, 30)} ${getComputedStyle(e).fontSize}`));
      expect(klein, `${was}: Kleintexte >= 14 px`).toEqual([]);
      const fuss = await page.locator("footer").first().evaluate((f) => ({ ragtRaus: f.scrollWidth > f.clientWidth + 1 }));
      expect(fuss.ragtRaus, `${was}: Fußzeile ragt nicht heraus`).toBe(false);
      const gefuellt = await gefuellteFlaechen(page);
      expect(gefuellt, `${was}: höchstens eine gefüllte Fläche: ${gefuellt.join(" | ")}`).toHaveLength(Math.min(gefuellt.length, 1));
      await axeMelden(page, test.info(), `look-seiten-hilfe-${sprache}-${breite}`);
      await kontrastMessen(page, `hilfe-${sprache}`, breite, gemessen);
      await bild(page, `hilfe-${sprache}`, breite);
      await context.close();
    }
  }
  kontrastAuswerten(gemessen, "Hilfe de/en");
});

test("Sonderseiten im Look (klein): /kontakt und /unter-16 dunkel, Kleintexte, Tippflächen, kein seitliches Scrollen, axe, Kontrast; /offline bleibt hell", async ({ browser }) => {
  const gemessen: Evaluated[] = [];
  for (const breite of [390, 1440]) {
    const page = await (await browser.newContext({ viewport: { width: breite, height: breite === 390 ? 844 : 900 }, colorScheme: "light" })).newPage();
    for (const [pfad, name] of [["/kontakt", "kontakt"], ["/unter-16", "unter-16"]] as const) {
      await page.goto(pfad);
      await expect(page.locator("[data-look]").first()).toBeVisible({ timeout: 60_000 });
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      expect(helligkeit(await hintergrund(page)), `${name}: dunkel`).toBeLessThan(DUNKEL);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `${name}: kein seitliches Scrollen`).toBe(true);
      const klein = await page.locator("main").evaluate((m) => [...m.querySelectorAll("p, li, a, span, h2")].filter((e) => e.getClientRects().length > 0 && e.children.length === 0 && (e.textContent ?? "").trim().length > 0 && parseFloat(getComputedStyle(e).fontSize) < 13.95).map((e) => `${(e.textContent ?? "").trim().slice(0, 30)} ${getComputedStyle(e).fontSize}`));
      expect(klein, `${name}: Kleintexte >= 14 px`).toEqual([]);
      await axeMelden(page, test.info(), `look-seiten-${name}-${breite}`);
      await kontrastMessen(page, name, breite, gemessen);
      await bild(page, `sonder-${name}`, breite);
    }
    await page.goto("/offline");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 60_000 });
    expect(helligkeit(await hintergrund(page)), "offline: bleibt hell").toBeGreaterThan(DUNKEL);
  }
  kontrastAuswerten(gemessen, "Sonderseiten");
});

test("Hallen im Look: /hallen und /hallen/[id] dunkel, höchstens eine gefüllte Fläche, Kleintexte, Tippflächen, kein seitliches Scrollen, axe, Kontrast", async ({ browser }) => {
  const [halle] = await query<{ id: string }>("insert into venues (name, city, source, verified, active, approval_status, is_partner) values ($1, 'Essen', 'manual', true, true, 'approved', true) returning id", [`Look-Halle ${run}`]);
  const gemessen: Evaluated[] = [];
  try {
    for (const breite of [390, 1440]) {
      const page = await (await browser.newContext({ viewport: { width: breite, height: breite === 390 ? 844 : 900 }, colorScheme: "light" })).newPage();
      for (const [pfad, name] of [["/hallen", "hallen"], [`/hallen/${halle.id}`, "hallen-detail"]] as const) {
        await page.goto(pfad);
        await expect(page.locator("[data-liste]")).toBeVisible({ timeout: 60_000 });
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        // Die Worker-DB hält die OSM-Hallenliste (weit über tausend Zeilen): Messung (axe, Kontrast) auf die ersten 15 Zeilen begrenzen, sonst läuft der Messprozess in den Speicher.
        await page.addStyleTag({ content: "[data-liste] ul > li:nth-child(n+16){display:none!important}" }); // ausblenden statt entfernen: die Hydration setzt entfernte Knoten sonst zurück
        expect(helligkeit(await hintergrund(page)), `${name}: dunkel`).toBeLessThan(DUNKEL);
        const klein = await page.locator("[data-liste]").evaluate((m) => [...m.querySelectorAll("p, li, a, span, label, dt, dd")].filter((e) => e.getClientRects().length > 0 && e.children.length === 0 && (e.textContent ?? "").trim().length > 0 && parseFloat(getComputedStyle(e).fontSize) < 13.95).map((e) => `${(e.textContent ?? "").trim().slice(0, 30)} ${getComputedStyle(e).fontSize}`));
        expect(klein, `${name}: Kleintexte >= 14 px`).toEqual([]);
        const niedrig = await page.locator("[data-liste]").evaluate((m) => [...m.querySelectorAll("button, a.btn, a.lk-karte, select")].filter((e) => e.getClientRects().length > 0 && e.getBoundingClientRect().height < 43.5).map((e) => `${(e.textContent ?? "").trim().slice(0, 30)} ${Math.round(e.getBoundingClientRect().height)}`));
        expect(niedrig, `${name}: Tippflächen >= 44 px`).toEqual([]);
        const gefuellt = await gefuellteFlaechen(page);
        expect(gefuellt, `${name} ${breite}: höchstens eine gefüllte Fläche: ${gefuellt.join(" | ")}`).toHaveLength(Math.min(gefuellt.length, 1));
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `${name}: kein seitliches Scrollen`).toBe(true);
        await axeMelden(page, test.info(), `look-seiten-${name}-${breite}`);
        await kontrastMessen(page, name, breite, gemessen);
        await bild(page, `hallen-${name}`, breite);
      }
    }
    kontrastAuswerten(gemessen, "Hallen");
  } finally {
    await query("delete from venues where id = $1", [halle.id]);
  }
});

test("Einladung zum Privatspiel (/spiel/[token]) im Look: Gast (neues Spiel, Altspiel) und angemeldet ohne Team; dunkel, höchstens eine gefüllte Fläche, Kleintexte, Tippflächen, kein seitliches Scrollen, axe, Kontrast", async ({ browser }) => {
  const orgId = await seedUser("lkeinl", "Veranstalter lkeinl");
  const teams: string[] = [];
  const spiele: string[] = [];
  const tokens: string[] = [];
  const neuesTeam = async (name: string, kind: "team" | "private") => {
    const [t] = await query<{ id: string }>("insert into teams (name, slug, city, created_by, kind) values ($1, $2, 'Essen', $3, $4) returning id", [name, `lkeinl-${run}-${teams.length}`.toLowerCase(), orgId, kind]);
    teams.push(t.id);
    return t.id;
  };
  const einladung = async (heimKind: "team" | "private", schluessel: string) => {
    const heim = await neuesTeam(`Einladung ${schluessel} ${run}`, heimKind);
    const gast = await neuesTeam(`Gegner ${schluessel}`, "private"); // Platzhalter-Gegner: der Link geht an den Captain des Gegners (art gegnerOffen), bei heimKind private ist es ein Altspiel (art alt)
    const [spiel] = await query<{ id: string }>("insert into matches (home_team_id, away_team_id, starts_at, duration_min, status, kind, visibility) values ($1, $2, now() + interval '3 days', 60, 'lobby', 'private', 'private') returning id", [heim, gast]);
    spiele.push(spiel.id);
    const token = `lkeinl-${schluessel}-${run}`;
    tokens.push(token);
    await query("insert into game_invites (token, match_id, created_by, expires_at) values ($1, $2, $3, now() + interval '7 days')", [token, spiel.id, orgId]);
    return token;
  };
  const gemessen: Evaluated[] = [];
  try {
    const neu = await einladung("team", "neu");
    const alt = await einladung("private", "alt");
    for (const breite of [390, 1440]) {
      const hoehe = breite === 390 ? 844 : 900;
      const gastPage = await (await browser.newContext({ viewport: { width: breite, height: hoehe }, colorScheme: "light" })).newPage();
      const userPage = await (await browser.newContext({ viewport: { width: breite, height: hoehe }, colorScheme: "light" })).newPage();
      await newUserLook(userPage, `lkeinlu${breite}`); // angemeldet, ohne Team
      for (const [page, token, name, zustand] of [[gastPage, neu, "neu-gast", null], [gastPage, alt, "alt-gast", null], [userPage, neu, "neu-ohne-team", "gegner-kein-team"]] as const) {
        const was = `${name} ${breite}`;
        await page.goto(`/spiel/${token}`);
        await expect(page.locator("[data-einladungsseite]"), was).toBeVisible({ timeout: 60_000 });
        if (zustand) await expect(page.getByTestId(zustand), `${was}: Zustand angemeldet ohne Team`).toBeVisible();
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        expect(helligkeit(await hintergrund(page)), `${was}: dunkel`).toBeLessThan(DUNKEL);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `${was}: kein seitliches Scrollen`).toBe(true);
        const klein = await page.locator("[data-einladungsseite]").evaluate((m) => [...m.querySelectorAll("p, li, a, span, label")].filter((e) => e.getClientRects().length > 0 && e.children.length === 0 && (e.textContent ?? "").trim().length > 0 && parseFloat(getComputedStyle(e).fontSize) < 13.95).map((e) => `${(e.textContent ?? "").trim().slice(0, 30)} ${getComputedStyle(e).fontSize}`));
        expect(klein, `${was}: Kleintexte >= 14 px`).toEqual([]);
        const niedrig = await page.locator("[data-einladungsseite]").evaluate((m) => [...m.querySelectorAll("button, a.btn, select, input")].filter((e) => e.getClientRects().length > 0 && e.getBoundingClientRect().height < 43.5).map((e) => `${(e.textContent ?? "").trim().slice(0, 30)} ${Math.round(e.getBoundingClientRect().height)}`));
        expect(niedrig, `${was}: Tippflächen >= 44 px`).toEqual([]);
        const gefuellt = await gefuellteFlaechen(page);
        expect(gefuellt, `${was}: höchstens eine gefüllte Fläche: ${gefuellt.join(" | ")}`).toHaveLength(Math.min(gefuellt.length, 1));
        expect(await page.locator("[data-einladungsseite]").evaluate((e) => Object.values(e.dataset).join("|")), `${was}: der Token steht in keinem data-Attribut`).not.toContain(token);
        await axeMelden(page, test.info(), `look-seiten-einladung-${name}-${breite}`);
        await kontrastMessen(page, `einladung-${name}`, breite, gemessen);
        await bild(page, `einladung-${name}`, breite);
      }
      // Zweitweg im Zustand „ohne Team“: „Link prüfen“ ist ein Umriss, nur „Eigenes Team gründen“ ist gefüllt
      const zweit = await userPage.getByRole("button", { name: "Link prüfen" }).evaluate((e) => getComputedStyle(e).backgroundColor);
      const akzent = await userPage.evaluate(() => {
        const probe = document.createElement("div");
        probe.style.background = "var(--accent)"; // aufgelöste Akzentfarbe als rgb(...), vergleichbar mit getComputedStyle
        document.body.appendChild(probe);
        const farbe = getComputedStyle(probe).backgroundColor;
        probe.remove();
        return farbe;
      });
      expect(akzent, `${breite}: Akzentfarbe aufgelöst`).toMatch(/^rgb/);
      expect(zweit, `Link prüfen ${breite}: nicht gefüllt (Umriss)`).not.toBe(akzent);
    }
    kontrastAuswerten(gemessen, "Einladung zum Privatspiel");
  } finally {
    for (const t of tokens) await query("delete from game_invites where token = $1", [t]);
    for (const m of spiele) await query("delete from matches where id = $1", [m]);
    for (const t of teams) await query("delete from teams where id = $1", [t]);
  }
});
