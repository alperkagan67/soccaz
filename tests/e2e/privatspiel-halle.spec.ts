import { expect, test } from "@playwright/test";
import { closeContexts, futureLocal, newUser, run } from "./helpers";
import { vollesTeamAnlegen } from "./helpers-team";
import { clickReady, waitHydrated } from "./flows";
import { query, seedUserRole } from "./helpers-db";

// Vertrag 011 AC-16 und AC-19: Hallenwahl im Formular "Privatspiel anlegen" (freiwillig). Halle MIT Zugang: Hinweis, 2 Stunden Vorlauf, Anfrage an die Halle.
test.describe.configure({ mode: "serial" });
test.setTimeout(150_000);

const MIT = `E2E AC16 Mit Zugang ${run}`;
const OHNE = `E2E AC16 Ohne Zugang ${run}`;
let mitId = "";
let ohneId = "";

test.beforeAll(async () => {
  const manager = await seedUserRole("ac16m", "player", "Hallenwirt AC16");
  const [a] = await query<{ id: string }>("insert into venues (name, city, is_partner, active, approval_status) values ($1, 'Essen', true, true, 'approved') returning id", [MIT]);
  const [b] = await query<{ id: string }>("insert into venues (name, city, is_partner, active, approval_status) values ($1, 'Essen', true, true, 'approved') returning id", [OHNE]);
  mitId = a.id;
  ohneId = b.id;
  await query("insert into venue_access (venue_id, user_id, status, assigned_at) values ($1, $2, 'active', now())", [mitId, manager]);
});
test.afterAll(async () => {
  await query("delete from venue_access where venue_id = any($1::uuid[])", [[mitId, ohneId]]);
  await query("delete from venues where id = any($1::uuid[])", [[mitId, ohneId]]);
});
test.afterEach(async ({ browser }) => {
  await closeContexts(browser);
});

// Das Feld hat step=900 (Viertelstunden ab min): ein Wert dazwischen blockiert das Absenden im Browser (Meldung 'Please enter a valid value'). Darum auf die nächste Viertelstunde AUFRUNDEN;
// Berlin liegt immer auf vollen Viertelstunden gegenüber UTC, die Rechnung ist von Zeitzone und Tageszeit unabhängig. 90 Minuten Vorlauf werden so 90 bis 105 Minuten (unter 2 Stunden).
const berlinIn = (minuten: number) => new Date(Math.ceil((Date.now() + minuten * 60_000) / 900_000) * 900_000).toLocaleString("sv-SE", { timeZone: "Europe/Berlin" }).slice(0, 16).replace(" ", "T");

test("Halle mit Zugang: Hinweis, unter 2 Stunden eine klare Meldung, mit genug Vorlauf entsteht das Spiel mit Anfrage an die Halle (390 Pixel)", async ({ browser }) => {
  const org = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await newUser(org, "ac16o");
  await vollesTeamAnlegen(org, "ac16o", run);
  await org.goto("/app/privatspiel/neu");
  await waitHydrated(org.getByLabel("Stadt"));
  await org.getByLabel("Stadt").selectOption("Essen");
  await org.getByLabel("Halle aus der Liste").selectOption({ label: MIT });
  await expect(org.getByTestId("halle-muss-zusagen")).toContainText("mindestens 2 Stunden");
  await expect(org.getByLabel("Halle und Adresse")).toHaveCount(0); // gewählte Halle ersetzt den Freitext
  if (await org.getByLabel("Kostenlos (0 €)").count()) await org.getByLabel("Kostenlos (0 €)").check(); // bei Zahlungen AUS gibt es keine Mietwahl (check() würde sonst bis zum Testende warten)
  await org.getByLabel("Anstoß (Datum und Uhrzeit)").fill(berlinIn(90));
  await clickReady(org.getByRole("button", { name: "Privatspiel anlegen" }));
  await expect(org.locator("p.error")).toContainText("2 Stunden");
  await expect(org).toHaveURL(/\/app\/privatspiel\/neu/);

  await org.getByLabel("Anstoß (Datum und Uhrzeit)").fill(futureLocal(3, "19:00"));
  await clickReady(org.getByRole("button", { name: "Privatspiel anlegen" }));
  await expect(org).toHaveURL(/\/lobby\/[0-9a-f-]{36}$/, { timeout: 40_000 });
  const matchId = org.url().split("/").pop()!;
  const [m] = await query<{ veto_status: string; venue_text: string }>("select veto_status, venue_text from matches where id = $1", [matchId]);
  expect(m).toMatchObject({ veto_status: "halls", venue_text: MIT });
  const req = await query<{ venue_id: string; status: string }>("select venue_id, status from match_hall_requests where match_id = $1", [matchId]);
  expect(req).toEqual([{ venue_id: mitId, status: "pending" }]);
});

test("Halle ohne Zugang: kein Hinweis, Freitext entfällt, das Spiel entsteht ab 1 Stunde ohne Anfrage; Freitext bleibt als Weg", async ({ browser }) => {
  const org = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await newUser(org, "ac16p");
  await vollesTeamAnlegen(org, "ac16p", run);
  await org.goto("/app/privatspiel/neu");
  await waitHydrated(org.getByLabel("Stadt"));
  await org.getByLabel("Stadt").selectOption("Essen");
  await org.getByLabel("Halle aus der Liste").selectOption({ label: OHNE });
  await expect(org.getByTestId("halle-muss-zusagen")).toHaveCount(0);
  if (await org.getByLabel("Kostenlos (0 €)").count()) await org.getByLabel("Kostenlos (0 €)").check();
  await org.getByLabel("Anstoß (Datum und Uhrzeit)").fill(berlinIn(90));
  await clickReady(org.getByRole("button", { name: "Privatspiel anlegen" }));
  await expect(org).toHaveURL(/\/lobby\/[0-9a-f-]{36}$/, { timeout: 40_000 });
  const matchId = org.url().split("/").pop()!;
  const [m] = await query<{ veto_status: string; venue_id: string | null }>("select veto_status, venue_id from matches where id = $1", [matchId]);
  expect(m).toMatchObject({ veto_status: "none", venue_id: ohneId });
  expect(await query("select 1 from match_hall_requests where match_id = $1", [matchId])).toHaveLength(0);

  // 569: kein Freitext mehr; fehlt die Halle, führt der Hinweis zur Hallenliste
  await org.goto("/app/privatspiel/neu");
  await waitHydrated(org.getByLabel("Stadt"));
  await org.getByLabel("Stadt").selectOption("Essen");
  await expect(org.getByLabel("Halle und Adresse")).toHaveCount(0);
  await expect(org.getByTestId("halle-fehlt").getByRole("link")).toHaveAttribute("href", "/hallen");
});
