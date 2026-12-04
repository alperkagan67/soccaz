import { expect, test } from "@playwright/test";
import { closeContexts, newUser, run } from "./helpers";
import { query, userIdByEmail } from "./helpers-db";

// Gratis-Turnier PR A (Zahlungen AUS wie in Produktion, global-setup): der Veranstalter legt ein Turnier ohne Preisangabe an (kein Preisfeld, kein Erklärkasten mit Treuhandkonto), die Turnierseite erklärt den Ablauf.
test.setTimeout(120_000);
test.afterEach(async ({ browser }) => {
  await closeContexts(browser);
});

test("Veranstalter legt ein kostenloses Turnier an: Gratis-Hinweis statt Preisfeld, Ablauf auf der Turnierseite", async ({ browser }) => {
  const org = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await newUser(org, "gta");
  const orgId = await userIdByEmail(`gta-${run}@test.local`);
  await query("update users set is_organizer = true where id = $1", [orgId]);
  const flags = await query<{ key: string; value: boolean }>("select key, value from settings where key in ('payments_enabled', 'card_payments_enabled')");
  expect(flags.every((f) => f.value !== true), "Zahlungen sind in dieser Umgebung AUS").toBe(true);

  await org.goto("/app/turniere/neu");
  await expect(org.getByTestId("free-explainer")).toContainText("Die Teilnahmegebühr regelt der Veranstalter außerhalb von Socaz.", { timeout: 60_000 });
  await expect(org.getByTestId("fee-explainer")).toHaveCount(0);
  await expect(org.getByLabel(/Hallenpreis/)).toHaveCount(0);
  await expect(org.locator("body")).not.toContainText("Treuhandkonto");
  await expect(org.locator("#maxTeams")).toHaveAttribute("max", "16");
  const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
  await org.getByLabel("Name des Turniers").fill(`Gratis-Cup ${run}`);
  await org.getByLabel(/Termin \(Beginn\)/).fill(`${day(12)}T10:00`);
  // Anmeldeschluss: Vorschlag 4 Tage vor Beginn (Gratis PR B), das Feld wird nicht von Hand gefuellt
  await expect(org.getByLabel("Anmeldeschluss")).toHaveValue(`${day(8)}T10:00`);
  await expect(org.getByTestId("deadline-hint")).toContainText("4 Tage vor Beginn");
  // Spielplan 15 + 5: Puffer-Feld (Standard 5) mit Hinweis, Live-Hinweis zur Plandauer gegen die Hallenzeit
  await expect(org.locator("#gapMinutes")).toHaveValue("5");
  await expect(org.getByTestId("gap-hint")).toContainText("das nächste Team einzuwechseln");
  await expect(org.getByTestId("gap-hint")).toContainText("läuft im Puffer das Golden Goal (2 Minuten)");
  await org.locator("#gapMinutes").fill("1");
  await expect(org.getByTestId("gap-hint")).toContainText("Mit weniger als 2 Minuten Puffer gibt es kein Golden Goal: bei Gleichstand geht es gleich in die Neunmeter.");
  await org.locator("#gapMinutes").fill("5");
  await expect(org.getByTestId("plan-hint")).toContainText("Der Spielplan dauert höchstens 75 Minuten, gebucht sind 180 Minuten. Zeiten ohne Puffer: 60 Minuten."); // 8 Teams, 15 + 5, Standard 3 Stunden
  await org.locator("#durationHours").fill("1");
  await expect(org.getByTestId("plan-hint")).toContainText("15 Minuten länger als die Hallenzeit"); // 75 gegen 60 Minuten
  await org.locator("#durationHours").fill("3");
  await org.waitForLoadState("networkidle");
  await org.getByRole("button", { name: "Turnier anlegen" }).click();
  await expect(org).toHaveURL(/\/turniere\/[0-9a-f-]{36}/, { timeout: 60_000 });
  const flow = org.getByTestId("free-flow");
  await expect(flow).toBeVisible();
  // Backlog 538: direkt nach dem Anlegen sagt die Seite, dass es geklappt hat und was als Nächstes kommt; der Hinweis nennt keinen unsichtbaren Knopf
  const neu = org.getByTestId("turnier-neu");
  await expect(neu).toContainText("Dein Turnier ist angelegt.");
  await expect(neu).toContainText("Nächster Schritt:");
  await expect(neu).toHaveAttribute("role", "status");
  await expect(org.getByTestId("organizer-box")).toContainText("Sobald mindestens 4 Teams komplett sind, erscheint hier der Knopf zum Starten.");
  await expect(org.getByTestId("organizer-box")).not.toContainText("den Knopf „Anmeldung schließen“");
  await expect(flow).toContainText("Teams melden sich über den Einladungslink an");
  await expect(flow).toContainText("Die Teilnahmegebühr regelt der Veranstalter außerhalb von Socaz.");
  await expect(org.getByTestId("pricing-box")).toHaveCount(0);
  const [t] = await query<{ total_cents: number; hourly_cents: number; venue_id: string | null }>("select total_cents, hourly_cents, venue_id from tournaments where name = $1", [`Gratis-Cup ${run}`]);
  expect(t).toEqual({ total_cents: 0, hourly_cents: 0, venue_id: null });

  // Backlog 538: ein Plattform-Admin verwaltet das Turnier zwar, hat es aber nicht angelegt; ein anderes Konto erst recht nicht
  const turnierUrl = new URL(org.url()).pathname;
  const admin = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await newUser(admin, "gtadm");
  await query("update users set role = 'admin' where id = $1", [await userIdByEmail(`gtadm-${run}@test.local`)]);
  await admin.goto(turnierUrl);
  await expect(admin.getByTestId("organizer-box")).toBeVisible();
  await expect(admin.getByTestId("turnier-neu")).toHaveCount(0);
  const fremd = await (await browser.newContext()).newPage();
  await newUser(fremd, "gtfremd");
  // privates Turnier: ohne den Einladungslink sähe das fremde Konto gar keine Turnierseite
  const [{ invite_token: token }] = await query<{ invite_token: string }>("select invite_token from tournaments where name = $1", [`Gratis-Cup ${run}`]);
  await fremd.goto(`${turnierUrl}?t=${token}`);
  await expect(fremd.getByTestId("tournament-name")).toBeVisible();
  await expect(fremd.getByTestId("turnier-neu")).toHaveCount(0);
  // älter als zehn Minuten: auch wer angelegt hat, sieht sie nicht mehr
  await query("update tournaments set created_at = now() - interval '11 minutes' where name = $1", [`Gratis-Cup ${run}`]);
  await org.reload();
  await expect(org.getByTestId("organizer-box")).toBeVisible();
  await expect(org.getByTestId("turnier-neu")).toHaveCount(0);
});
