import { expect, test, type Page } from "@playwright/test";
import { parseBerlinLocal } from "../../src/lib/time";
import { CITIES } from "../../src/lib/validation";
import { closeContexts, createTeam, newUser, run } from "./helpers";
import { clickReady } from "./flows";
import { query, userIdByEmail } from "./helpers-db";

// Vertrag 011 AC-12, Option A (Zeitwahl und Hallen): Eine Zeit, zu der in der Stadt keine Halle frei ist, ist nicht wählbar; der Hinweis nennt die nächste freie Zeit und ein Klick übernimmt sie (keine Sackgasse).
// Die Stadt ist eine ohne andere Halle (CI-Datenbank frisch, lokal die erste freie); die Testhalle ist nur Mo bis Fr 17 bis 22 Uhr geöffnet und wird am Ende immer wieder entfernt (Testisolation:
// eine Halle bleibt sonst in der Test-Datenbank und beeinflusst den Hallen-Pool anderer Tests).
test.setTimeout(150_000);

const halleIds: string[] = [];
const teamIds: string[] = [];

test.afterEach(async ({ browser }) => {
  await closeContexts(browser);
  for (const id of halleIds.splice(0)) {
    await query("delete from venue_closures where venue_id = $1", [id]);
    await query("delete from venue_opening_hours where venue_id = $1", [id]);
    await query("delete from venue_access where venue_id = $1", [id]);
    await query("delete from venues where id = $1", [id]);
  }
  for (const id of teamIds.splice(0)) {
    await query("delete from match_options where match_id in (select id from matches where home_team_id = $1)", [id]);
    await query("delete from match_participants where match_id in (select id from matches where home_team_id = $1)", [id]);
    await query("delete from matches where home_team_id = $1", [id]);
  }
});

/** Eine Stadt ohne Halle, mit einer Testhalle (Mo bis Fr 17 bis 22 Uhr). */
async function teststadt(): Promise<string> {
  for (const c of CITIES) {
    if (c === "Andere (NRW)") continue;
    const [{ n }] = await query<{ n: number }>("select count(*)::int as n from venues where city = $1", [c]);
    if (n === 0) {
      const [v] = await query<{ id: string }>("insert into venues (name, city, is_partner, active, approval_status) values ($1, $2, true, true, 'approved') returning id", [`E2E Zeitwahl Halle ${run}`, c]);
      halleIds.push(v.id);
      await query("insert into venue_opening_hours (venue_id, weekday, opens_min, closes_min) select $1, d, 1020, 1320 from generate_series(1, 5) d", [v.id]);
      return c;
    }
  }
  throw new Error("Keine Stadt ohne Halle in der Testdatenbank");
}

/** Der nächste Samstag (mindestens 4 Tage voraus) um 19:00 als Wert für datetime-local. */
function samstag(): string {
  for (let i = 4; i < 12; i++) {
    const d = new Date(Date.now() + i * 86_400_000);
    if (new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Berlin", weekday: "short" }).format(d) === "Sat") return `${new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(d)}T19:00`;
  }
  throw new Error("kein Samstag");
}

const hinweis = (page: Page) => page.getByTestId("zeit-hinweis");

test("Spielsuche: Samstag-Abend ist nicht wählbar, der Hinweis nennt die nächste freie Zeit, ein Klick übernimmt sie, die Suche wird angelegt", async ({ browser }) => {
  const stadt = await teststadt();
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await newUser(page, "zw1");
  await createTeam(page, `Zeitwahl ${run}`);
  await page.goto("/app/suche/neu");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Stadt").selectOption(stadt);
  await page.getByLabel(/Anstoß/).fill(samstag());

  // Hinweis: keine Halle frei, mit nächster freier Zeit (ein Wochentag); der Bereich steht als Status im Dokument
  await expect(page.getByTestId("zeit-hinweis-keine-halle-frei")).toContainText(`in ${stadt} keine Halle frei`, { timeout: 30_000 });
  await expect(hinweis(page)).toHaveAttribute("role", "status");
  const nehmen = page.getByTestId("zeit-nehmen");
  await expect(nehmen).toContainText("Diese Zeit eintragen");
  expect((await nehmen.boundingBox())!.height).toBeGreaterThanOrEqual(44);

  // Ohne den Hinweis zu nutzen lehnt auch der Server ab (mit derselben Meldung am Feld)
  await clickReady(page.getByRole("button", { name: "Spielsuche erstellen" }));
  await expect(page.getByText(`in ${stadt} keine Halle frei`).first()).toBeVisible();

  // Ein Klick: die vorgeschlagene Zeit steht im Feld, der Hinweis verschwindet, die Suche geht durch
  await clickReady(nehmen);
  await expect(page.getByLabel(/Anstoß/)).not.toHaveValue(samstag());
  await expect(page.getByLabel(/Anstoß/)).toBeFocused(); // der Knopf verschwindet: der Fokus bleibt im Feld
  await expect(page.getByTestId("zeit-hinweis-keine-halle-frei")).toHaveCount(0, { timeout: 30_000 });
  await expect(page.getByTestId("zeit-uebernommen")).toContainText("Noch nicht gespeichert: Jetzt „Spielsuche erstellen“ wählen"); // gespeichert ist noch nichts
  await clickReady(page.getByRole("button", { name: "Spielsuche erstellen" }));
  await expect(page).toHaveURL(/\/suche\/[0-9a-f-]{36}$/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});

test("Lobby: ein Terminvorschlag zu einer Zeit ohne freie Halle zeigt den Hinweis mit nächster freier Zeit; mit der übernommenen Zeit geht der Vorschlag durch", async ({ browser }) => {
  const stadt = await teststadt();
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  await newUser(page, "zw2");
  const boss = await userIdByEmail(`zw2-${run}@test.local`);
  // Zwei Teams und ein Spiel mit offener Terminwahl (direkt angelegt); das Heimteam gehört dem angemeldeten Konto
  const [gegner] = await query<{ id: string }>("insert into users (email, name, city, onboarded_at) values ($1, $2, $3, now()) returning id", [`zw2g-${run}@test.local`, "Gegner Zeitwahl", stadt]);
  const [heim] = await query<{ id: string }>("insert into teams (name, slug, city, created_by) values ($1, $2, $3, $4) returning id", [`E2E Zeitwahl Heim ${run}`, `e2e-zw-heim-${run}`, stadt, boss]);
  const [gast] = await query<{ id: string }>("insert into teams (name, slug, city, created_by) values ($1, $2, $3, $4) returning id", [`E2E Zeitwahl Gast ${run}`, `e2e-zw-gast-${run}`, stadt, gegner.id]);
  teamIds.push(heim.id);
  await query("insert into team_members (team_id, user_id, role) values ($1, $2, 'admin'), ($3, $4, 'admin')", [heim.id, boss, gast.id, gegner.id]);
  const [spiel] = await query<{ id: string }>(
    "insert into matches (home_team_id, away_team_id, starts_at, duration_min, visibility, scheduling_open, scheduling_deadline) values ($1, $2, now() + interval '14 days', 60, 'public', true, now() + interval '48 hours') returning id",
    [heim.id, gast.id],
  );
  await query("insert into match_participants (match_id, user_id, team_id) values ($1, $2, $3), ($1, $4, $5)", [spiel.id, boss, heim.id, gegner.id, gast.id]);

  await page.goto(`/lobby/${spiel.id}`);
  await page.waitForLoadState("networkidle");
  await page.locator("#opt-start").fill(samstag());
  await expect(page.getByTestId("zeit-hinweis-keine-halle-frei")).toContainText(`in ${stadt} keine Halle frei`, { timeout: 30_000 });
  await clickReady(page.getByRole("button", { name: "Vorschlag machen" }));
  await expect(page.getByText(`in ${stadt} keine Halle frei`).first()).toBeVisible();

  await expect(page.getByTestId("zeit-hinweis")).toContainText("gilt für eure Einigung, nicht für den Spieltermin"); // Frist der Terminwahl erklärt
  await clickReady(page.getByTestId("zeit-nehmen"));
  await expect(page.getByTestId("zeit-hinweis-keine-halle-frei")).toHaveCount(0, { timeout: 30_000 });
  await expect(page.getByTestId("zeit-uebernommen")).toContainText("Jetzt „Vorschlag machen“ wählen");
  await clickReady(page.getByRole("button", { name: "Vorschlag machen" }));
  await expect(page.getByText("Vorschlag gemacht.")).toBeVisible();
  expect(await query("select 1 from match_options where match_id = $1", [spiel.id])).toHaveLength(1);
});

test("Lobby mit vereinbartem Zeitfenster: die nächste freie Zeit stammt aus der Auswahl (nie ein leeres Feld), der Vorschlag geht durch", async ({ browser }) => {
  const stadt = await teststadt();
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await newUser(page, "zw3");
  const boss = await userIdByEmail(`zw3-${run}@test.local`);
  const [gegner] = await query<{ id: string }>("insert into users (email, name, city, onboarded_at) values ($1, $2, $3, now()) returning id", [`zw3g-${run}@test.local`, "Gegner Zeitwahl", stadt]);
  const [heim] = await query<{ id: string }>("insert into teams (name, slug, city, created_by) values ($1, $2, $3, $4) returning id", [`E2E Zeitwahl Fenster Heim ${run}`, `e2e-zwf-heim-${run}`, stadt, boss]);
  const [gast] = await query<{ id: string }>("insert into teams (name, slug, city, created_by) values ($1, $2, $3, $4) returning id", [`E2E Zeitwahl Fenster Gast ${run}`, `e2e-zwf-gast-${run}`, stadt, gegner.id]);
  teamIds.push(heim.id);
  await query("insert into team_members (team_id, user_id, role) values ($1, $2, 'admin'), ($3, $4, 'admin')", [heim.id, boss, gast.id, gegner.id]);
  // Zeitfenster: Samstag 17 bis 21 Uhr und Montag danach 16 bis 22 Uhr (Berliner Zeit)
  const tagStr = (add: number, hh: string) => {
    for (let i = 5; i < 20; i++) {
      const d = new Date(Date.now() + i * 86_400_000);
      const w = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Berlin", weekday: "short" }).format(d);
      if ((add === 0 && w === "Sat") || (add === 1 && w === "Mon" && i > 8)) return `${new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(d)}T${hh}`;
    }
    throw new Error("kein Tag");
  };
  const berlinZuUtc = (lokal: string) => parseBerlinLocal(lokal)!.toISOString();
  const fenster = JSON.stringify([
    { from: berlinZuUtc(tagStr(0, "17:00")), to: berlinZuUtc(tagStr(0, "21:00")) },
    { from: berlinZuUtc(tagStr(1, "16:00")), to: berlinZuUtc(tagStr(1, "22:00")) },
  ]);
  const [spiel] = await query<{ id: string }>("insert into matches (home_team_id, away_team_id, starts_at, duration_min, visibility, scheduling_open, scheduling_deadline, time_windows) values ($1, $2, now() + interval '14 days', 60, 'public', true, now() + interval '48 hours', $3::jsonb) returning id", [heim.id, gast.id, fenster]);
  await query("insert into match_participants (match_id, user_id, team_id) values ($1, $2, $3), ($1, $4, $5)", [spiel.id, boss, heim.id, gegner.id, gast.id]);

  await page.goto(`/lobby/${spiel.id}`);
  await page.waitForLoadState("networkidle");
  const auswahl = page.locator("#opt-start");
  await expect(auswahl).toBeVisible();
  await auswahl.selectOption({ index: 1 }); // die erste Uhrzeit im Samstags-Fenster: die Halle ist samstags geschlossen
  await expect(page.getByTestId("zeit-hinweis-keine-halle-frei")).toContainText(`in ${stadt} keine Halle frei`, { timeout: 30_000 });
  await clickReady(page.getByTestId("zeit-nehmen"));
  await expect(page.getByTestId("zeit-uebernommen")).toBeVisible({ timeout: 30_000 });
  // das Auswahlfeld zeigt eine echte Uhrzeit aus der Liste (nicht leer) und hat den Fokus
  expect(await auswahl.inputValue()).not.toBe("");
  await expect(auswahl).toBeFocused();
  await clickReady(page.getByRole("button", { name: "Vorschlag machen" }));
  await expect(page.getByText("Vorschlag gemacht.")).toBeVisible();
  expect(await query("select 1 from match_options where match_id = $1", [spiel.id])).toHaveLength(1);
});

test("Herausfordern über die Spielsuche-Maske: derselbe Hinweis, danach steht Jetzt Herausfordern wählen; die Herausforderung wird angelegt", async ({ browser }) => {
  const stadt = await teststadt();
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  await newUser(page, "zw4");
  await createTeam(page, `Zeitwahl Herausforderer ${run}`);
  const boss = await userIdByEmail(`zw4-${run}@test.local`);
  const [gegner] = await query<{ id: string }>("insert into users (email, name, city, onboarded_at) values ($1, $2, $3, now()) returning id", [`zw4g-${run}@test.local`, "Gegner Herausforderung", stadt]);
  const [gast] = await query<{ id: string }>("insert into teams (name, slug, city, created_by) values ($1, $2, $3, $4) returning id", [`E2E Zeitwahl Ziel ${run}`, `e2e-zw-ziel-${run}`, stadt, gegner.id]);
  await query("insert into team_members (team_id, user_id, role) values ($1, $2, 'admin')", [gast.id, gegner.id]);
  void boss;
  await page.goto(`/app/suche/neu?gegner=e2e-zw-ziel-${run}`);
  await page.waitForLoadState("networkidle");
  await page.getByLabel(/Anstoß/).fill(samstag());
  await expect(page.getByTestId("zeit-hinweis-keine-halle-frei")).toContainText(`in ${stadt} keine Halle frei`, { timeout: 30_000 });
  await clickReady(page.getByTestId("zeit-nehmen"));
  await expect(page.getByTestId("zeit-uebernommen")).toContainText("Jetzt „Herausfordern“ wählen");
  await clickReady(page.getByRole("button", { name: "Herausfordern" }));
  await expect(page).toHaveURL(/\/suche\/[0-9a-f-]{36}$/);
});
