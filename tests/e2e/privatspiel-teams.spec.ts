import { expect, test } from "@playwright/test";
import { closeContexts, futureLocal, newUser, run } from "./helpers";
import { clickReady } from "./flows";
import { query } from "./helpers-db";
import { vollesTeamAnlegen } from "./helpers-team";

// Team-Pflicht, Privatspiel neu: Captain legt für sein vollständiges Team an, der Captain des Gegners nimmt per Link mit seinem Team an, danach läuft alles über die Teams.
// Erstnutzer-Tests P1 (Captain), P2 (Gegner-Captain), P4 (ohne Team: weicher Block mit Weg zum Team). Die Spieler-Seite (P3) deckt die Lobby-Anzeige unten ab.
test.setTimeout(240_000);
test.describe.configure({ mode: "serial" });
test.afterEach(async ({ browser }) => {
  await closeContexts(browser);
});

test("Captain legt an, Gegner-Captain nimmt an, die Lobby zeigt beide echten Teams ohne Platzhalter", async ({ browser }) => {
  const a = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await newUser(a, "ptA");
  const teamA = await vollesTeamAnlegen(a, "ptA", run);

  // P1: Formular, Team vorgewählt, Stand sichtbar, anlegen
  await a.goto("/app/privatspiel/neu");
  await expect(a.getByTestId("team-stand")).toContainText("kann das Spiel anlegen");
  await a.getByLabel("Anstoß (Datum und Uhrzeit)").fill(futureLocal(6, "19:00"));
  await a.getByLabel("Halle und Adresse").fill(`E2E Teamhalle ${run}, Hauptstr. 3`);
  await a.getByRole("button", { name: "Privatspiel anlegen" }).click();
  await expect(a).toHaveURL(/\/lobby\/[0-9a-f-]{36}$/, { timeout: 40_000 });
  const matchId = a.url().split("/").pop()!;
  const link = await a.getByTestId("game-invite").getByRole("textbox").inputValue();
  expect(link).toContain("/spiel/");
  await expect(a.getByTestId("game-invite")).toContainText("Captain");
  // das Platzhalter-Team taucht nirgends als Team auf
  expect((await query("select 1 from teams where kind = 'team' and name in ('Gegner offen', 'Gegner noch nicht dabei')")).length).toBe(0);

  // P2: Gegner-Captain mit eigenem vollständigem Team nimmt an
  const b = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await newUser(b, "ptB");
  const teamB = await vollesTeamAnlegen(b, "ptB", run);
  await b.goto(link);
  await expect(b.getByTestId("game-invite-page")).toContainText("sucht einen Gegner");
  await b.getByRole("button", { name: "Spiel annehmen" }).click();
  await expect(b).toHaveURL(new RegExp(`/lobby/${matchId}$`), { timeout: 40_000 });
  await expect(b.getByText(teamA).first()).toBeVisible();
  await expect(b.getByText(teamB).first()).toBeVisible();
  await expect(b.getByTestId("game-invite")).toHaveCount(0); // der Link ist verbraucht

  // der alte Link führt nur noch zur neutralen Meldung
  await a.reload();
  await expect(a.getByTestId("game-invite")).toHaveCount(0);
  const c = await (await browser.newContext()).newPage();
  await c.goto(link);
  await expect(c.getByText("Einladung nicht gültig")).toBeVisible();

  const [m] = await query<{ away: string }>("select away_team_id as away from matches where id = $1", [matchId]);
  const [t] = await query<{ kind: string; name: string }>("select kind, name from teams where id = $1", [m.away]);
  expect(t).toMatchObject({ kind: "team", name: teamB });
});

test("Ohne Team: weicher Block mit Weg zum Team, beim Anlegen und beim Annehmen (P4)", async ({ browser }) => {
  const x = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await newUser(x, "ptX");
  await x.goto("/app/privatspiel/neu");
  const karte = x.getByTestId("privatspiel-kein-team");
  await expect(karte).toContainText("Zwei Wege");
  await expect(karte.getByRole("link", { name: /Eigenes Team gründen/ })).toBeVisible();
  await expect(karte.getByTestId("einladungslink-einfuegen")).toBeVisible(); // zweiter Weg: Link einfügen
  await expect(x.getByRole("button", { name: "Privatspiel anlegen" })).toHaveCount(0);

  // Gegner ohne Team öffnet einen Link
  const a = await (await browser.newContext()).newPage();
  await newUser(a, "ptC");
  await vollesTeamAnlegen(a, "ptC", run);
  await a.goto("/app/privatspiel/neu");
  await a.getByLabel("Anstoß (Datum und Uhrzeit)").fill(futureLocal(6, "20:00"));
  await a.getByLabel("Halle und Adresse").fill(`E2E Teamhalle2 ${run}, Hauptstr. 4`);
  await a.getByRole("button", { name: "Privatspiel anlegen" }).click();
  await expect(a).toHaveURL(/\/lobby\/[0-9a-f-]{36}$/, { timeout: 40_000 });
  const link = await a.getByTestId("game-invite").getByRole("textbox").inputValue();
  await x.goto(link);
  await expect(x.getByTestId("gegner-kein-team")).toContainText("Zwei Wege");
  await expect(x.getByRole("link", { name: /Eigenes Team gründen/ })).toHaveAttribute("href", /next=/);
  await expect(x.getByTestId("gegner-kein-team").getByTestId("einladungslink-einfuegen")).toBeVisible(); // zweiter Weg
});

test("Team mit zu wenigen Mitgliedern: das Formular nennt n von N statt eines Fehlers beim Absenden", async ({ browser }) => {
  const a = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await newUser(a, "ptD");
  const { createTeam } = await import("./helpers");
  await createTeam(a, `PT ptD ${run}`.slice(0, 40)); // nur der Captain
  await a.goto("/app/privatspiel/neu");
  await expect(a.getByTestId("team-stand")).toContainText("1 von 4 Mitgliedern");
  await a.getByLabel("Spieler insgesamt").fill("22");
  await expect(a.getByTestId("team-stand")).toContainText("11 je Team"); // Format erklärt: Mindestzahl je Team, Rest füllt die Lobby

});

test("Ohne Team, zweiter Weg: Einladungslink eines Teams einfügen führt ins Team; ein ungültiger Link zeigt eine klare Meldung (P4)", async ({ browser }) => {
  const cap = await (await browser.newContext()).newPage();
  await newUser(cap, "ptE");
  const teamName = await vollesTeamAnlegen(cap, "ptE", run);
  const [t] = await query<{ id: string; slug: string; created_by: string }>("select id, slug, created_by from teams where name = $1", [teamName]);
  // Einladungstoken zur Laufzeit gebildet (keine festen Schlüssel-Literale im Repo)
  const token = Buffer.from(`${run}${Date.now()}`.padEnd(16, "x")).toString("base64url").slice(0, 22);
  await query("insert into invites (token, team_id, created_by, expires_at) values ($1, $2, $3, now() + interval '7 days')", [token, t.id, t.created_by]);

  const x = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await newUser(x, "ptF");
  await x.goto("/app/privatspiel/neu");
  const feld = x.getByTestId("einladungslink-einfuegen");
  await feld.getByLabel("Einladungslink eines Teams einfügen").fill("das ist kein link");
  await clickReady(feld.getByRole("button", { name: "Link prüfen" }));
  await expect(feld.getByRole("alert")).toBeVisible();
  await feld.getByLabel("Einladungslink eines Teams einfügen").fill(`${new URL(x.url()).origin}/einladung/${token}`);
  await clickReady(feld.getByRole("button", { name: "Link prüfen" }));
  // erst Bestätigung mit Teamname, kein sofortiger Beitritt
  await expect(x.getByTestId("einladungslink-team")).toContainText(teamName);
  expect((await query("select 1 from team_members where team_id = $1 and user_id = (select id from users where email = $2)", [t.id, `ptF-${run}@test.local`])).length).toBe(0);
  await clickReady(x.getByRole("button", { name: "Beitreten", exact: true }));
  await expect(x).toHaveURL((u) => u.pathname === `/teams/${t.slug}` && u.searchParams.get("beigetreten") === "1" && u.searchParams.get("zurueck") === "privatspiel", { timeout: 60_000 });
  await expect(x.getByTestId("team-beigetreten")).toBeVisible();
  await expect(x.getByTestId("team-spiele-captain")).toContainText("legt der Captain an");
  await expect(x.getByTestId("team-rueckweg")).toHaveAttribute("href", "/app/privatspiel/neu");
});
