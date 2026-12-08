import { expect, test, type Browser } from "@playwright/test";
import { ratingFromElo } from "../../src/lib/rating";
import { closeContexts, devLogin, run, seedUser, testDb } from "./helpers";

// Profilsicht: Fremde sehen bei privatem Profil nur den Namen. Geprüft wird die ausgelieferte Seite (HTML UND RSC-Daten), nicht nur das Sichtbare.
test.describe.configure({ mode: "serial" });
test.setTimeout(120_000);
test.afterEach(async ({ browser }) => {
  await closeContexts(browser);
});

// Profi-Kennzeichen im HTML (>Profi<) oder in der RSC-Nutzlast ("children":"Profi")
const PROFI = /(>|"children":")Profi(<|")/;
const POSITION = /Sturm|Angriff/;
const WERTUNG = new RegExp(`(>|"rating":)${ratingFromElo(1337)}(<|[,}])`);
const GEHEIM_NAME = `Geheimname${run}`;

async function seite(browser: Browser, key: string, name: string, pfad: string): Promise<string> {
  const page = await (await browser.newContext()).newPage();
  await devLogin(page, `${key}-${run}@test.local`, name, pfad);
  await page.waitForURL(new RegExp(pfad.replace(/[/?]/g, ".")));
  const html = await page.content();
  // RSC-Nutzlast: dieselbe Seite als Flight-Antwort anfordern (alles, was an Client-Komponenten geht, steht dort)
  const rsc = await page.request.get(pfad, { headers: { RSC: "1" } });
  return html + "\n" + (await rsc.text());
}

test("Teamseite und Lobby: privates Profil für Fremde nur mit Namen, für das Team und den Inhaber vollständig", async ({ browser }) => {
  const admin = await seedUser("pvsa", `Capt ${run}`);
  const privat = await seedUser("pvsp", GEHEIM_NAME);
  const mate = await seedUser("pvsm", `Mate ${run}`);
  await seedUser("pvsf", `Fremd ${run}`);
  const db = testDb();
  await db.query("update users set profile_public = false, is_verified_pro = true, position = 'Angriff' where id = $1", [privat]);
  await db.query("insert into player_stats (user_id, matches, wins, goals, elo) values ($1, 5, 3, 2, 1337) on conflict (user_id) do update set matches = 5, elo = 1337", [privat]);
  const t = (await db.query("insert into teams (name, slug, city, created_by) values ($1, $2, 'Essen', $3) returning id", [`PF Heim ${run}`, `pf-heim-${run}`, admin])).rows[0].id;
  const g = (await db.query("insert into teams (name, slug, city, created_by) values ($1, $2, 'Essen', $3) returning id", [`PF Gast ${run}`, `pf-gast-${run}`, admin])).rows[0].id;
  for (const [u, r] of [[admin, "admin"], [privat, "player"], [mate, "player"]] as const) await db.query("insert into team_members (team_id, user_id, role) values ($1, $2, $3)", [t, u, r]);
  await db.query("insert into team_members (team_id, user_id, role) values ($1, $2, 'admin') on conflict do nothing", [g, admin]);
  const m = (await db.query("insert into matches (home_team_id, away_team_id, starts_at, duration_min, status) values ($1, $2, now() + interval '3 days', 60, 'lobby') returning id", [t, g])).rows[0].id;
  await db.query("insert into match_participants (match_id, user_id, team_id) values ($1, $2, $3), ($1, $4, $3)", [m, admin, t, privat]);

  for (const pfad of [`/teams/pf-heim-${run}`, `/lobby/${m}`]) {
    const fremd = await seite(browser, "pvsf", `Fremd ${run}`, pfad);
    expect(fremd, `Fremder auf ${pfad}`).toContain(GEHEIM_NAME);
    expect(fremd, `Fremder: Profil-Link auf ${pfad}`).not.toContain(`/spieler/${privat}`);
    expect(fremd, `Fremder: Position auf ${pfad}`).not.toMatch(POSITION); // angezeigt wird „Sturm“ (position-anzeige.ts), gespeichert „Angriff“
    expect(fremd, `Fremder: Wertung auf ${pfad}`).not.toMatch(WERTUNG);
    expect(fremd, `Fremder: Profi-Kennzeichen auf ${pfad}`).not.toMatch(PROFI);

    const mitglied = await seite(browser, "pvsm", `Mate ${run}`, pfad);
    // Teamseite: Felder frei (Position, Wertung), aber KEIN Profil-Link, solange das Profil privat ist (Entscheid C: Link nur bei offenem Profil); Lobby: die Teilnehmerzeile hat keinen Link, dort zeigt das Profi-Kennzeichen, dass die Felder frei sind
    if (pfad.startsWith("/teams/")) {
      expect(mitglied, `Teammitglied: kein Link auf ${pfad}`).not.toContain(`/spieler/${privat}`);
      expect(mitglied, `Teammitglied: Position auf ${pfad}`).toMatch(POSITION);
      expect(mitglied, `Teammitglied: Wertung auf ${pfad}`).toMatch(WERTUNG);
    }
    else expect(mitglied, `Teammitglied auf ${pfad}`).toMatch(PROFI);

    const inhaber = await seite(browser, "pvsp", GEHEIM_NAME, pfad);
    expect(inhaber, `Inhaber auf ${pfad}`).toContain(GEHEIM_NAME);
  }
});

// Torjägerliste (Orchestrator 07.12.): der Name eines privaten Profils bleibt, aber kein Profil-Link und keine weiteren Felder; Gäste bekommen die Liste gar nicht. HTML UND RSC-Nutzlast.
test("Torjäger: privater Name ohne Link und ohne Profilfelder (Fremder, Teammitglied), Gast sieht nichts davon", async ({ browser }) => {
  const admin = await seedUser("tjsa", `TCapt ${run}`);
  const privat = await seedUser("tjsp", `Tor${GEHEIM_NAME}`);
  const mate = await seedUser("tjsm", `TMate ${run}`);
  await seedUser("tjsf", `TFremd ${run}`);
  const db = testDb();
  await db.query("update users set profile_public = false, profile_guest_visible = false, is_verified_pro = true, position = 'Angriff' where id = $1", [privat]);
  await db.query("insert into player_stats (user_id, matches, wins, goals, elo) values ($1, 5, 3, 2, 1337) on conflict (user_id) do update set matches = 5, elo = 1337", [privat]);
  const t = (await db.query("insert into teams (name, slug, city, created_by) values ($1, $2, 'Essen', $3) returning id", [`TJ Heim ${run}`, `tj-heim-${run}`, admin])).rows[0].id;
  const g = (await db.query("insert into teams (name, slug, city, created_by) values ($1, $2, 'Essen', $3) returning id", [`TJ Gast ${run}`, `tj-gast-${run}`, admin])).rows[0].id;
  for (const [u, r] of [[admin, "admin"], [privat, "player"], [mate, "player"]] as const) await db.query("insert into team_members (team_id, user_id, role) values ($1, $2, $3)", [t, u, r]);
  const m = (await db.query("insert into matches (home_team_id, away_team_id, starts_at, duration_min, status, visibility) values ($1, $2, now() - interval '3 days', 60, 'played', 'public') returning id", [t, g])).rows[0].id;
  await db.query("insert into match_results (match_id, home_score, away_score, confirmed_home, confirmed_away) values ($1, 2, 1, true, true)", [m]);
  await db.query("insert into match_events (match_id, team_id, type, user_id) values ($1, $2, 'goal', $3), ($1, $2, 'goal', $3)", [m, t, privat]);
  const pfad = `/teams/tj-heim-${run}`;

  for (const [key, label] of [["tjsf", "Fremder"], ["tjsm", "Teammitglied"]] as const) {
    const s = await seite(browser, key, key === "tjsf" ? `TFremd ${run}` : `TMate ${run}`, pfad);
    const torjaeger = s.slice(s.indexOf("Torjäger"));
    expect(s, `${label}: Torjäger-Block`).toContain("Torjäger");
    expect(torjaeger, `${label}: Name steht`).toContain(`Tor${GEHEIM_NAME}`);
    expect(s, `${label}: Profil-Link`).not.toContain(`/spieler/${privat}`);
    if (key === "tjsf") { // das Teammitglied darf die Felder sehen, nur der Link fehlt (oben)
      expect(s, `${label}: Profi-Kennzeichen`).not.toMatch(PROFI);
      expect(s, `${label}: Position`).not.toMatch(POSITION);
      expect(s, `${label}: Wertung`).not.toMatch(WERTUNG);
    }
  }

  // Gast: kein Block, kein Name, keine Kennung (HTML und RSC)
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto(pfad);
  const gast = (await page.content()) + "\n" + (await (await page.request.get(pfad, { headers: { RSC: "1" } })).text());
  expect(gast, "Gast: Name").not.toContain(`Tor${GEHEIM_NAME}`);
  expect(gast, "Gast: Kennung").not.toContain(privat);
  expect(gast, "Gast: Torjäger-Block").not.toContain('data-testid="top-scorers"');
});
