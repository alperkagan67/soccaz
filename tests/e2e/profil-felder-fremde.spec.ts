import { expect, test, type Browser } from "@playwright/test";
import { closeContexts, devLogin, run, seedUser, testDb } from "./helpers";

// Profilsicht: Fremde sehen bei privatem Profil nur den Namen. Geprüft wird die ausgelieferte Seite (HTML UND RSC-Daten), nicht nur das Sichtbare.
test.describe.configure({ mode: "serial" });
test.setTimeout(120_000);
test.afterEach(async ({ browser }) => {
  await closeContexts(browser);
});

// Profi-Kennzeichen im HTML (>Profi<) oder in der RSC-Nutzlast ("children":"Profi")
const PROFI = /(>|"children":")Profi(<|")/;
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
    expect(fremd, `Fremder: Position auf ${pfad}`).not.toMatch(/Angriff|Stürmer/);
    expect(fremd, `Fremder: Profi-Kennzeichen auf ${pfad}`).not.toMatch(PROFI);

    const mitglied = await seite(browser, "pvsm", `Mate ${run}`, pfad);
    // Teamseite: Profil-Link; Lobby: die Teilnehmerzeile hat keinen Link, dort zeigt das Profi-Kennzeichen, dass die Felder frei sind
    if (pfad.startsWith("/teams/")) expect(mitglied, `Teammitglied auf ${pfad}`).toContain(`/spieler/${privat}`);
    else expect(mitglied, `Teammitglied auf ${pfad}`).toMatch(PROFI);

    const inhaber = await seite(browser, "pvsp", GEHEIM_NAME, pfad);
    expect(inhaber, `Inhaber auf ${pfad}`).toContain(GEHEIM_NAME);
  }
});
