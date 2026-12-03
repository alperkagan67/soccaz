import { expect, test } from "@playwright/test";
import { closeContexts, newUser, run } from "./helpers";
import { query, userIdByEmail } from "./helpers-db";
import { clickReady } from "./flows";

// Vertrag 011 AC-12, Hallenseite: Öffnungszeiten je Wochentag und Sperrzeiten pflegen; "Zeiten auf Anfrage" mit Aufforderung auf /halle; kein Zugang = 404. Handy (390 px), ohne Überlauf.
test.setTimeout(150_000);

// Die Halle dieses Tests darf nicht in der Test-Datenbank bleiben (auch nicht bei einem Fehler): eine Halle mit aktivem Betreiber-Zugang käme in den Hallen-Pool des Matchmaking-Tests (gleicher CI-Teil),
// der Betreiber müsste antworten und das Veto begänne nie. Darum: Halle inaktiv anlegen UND am Ende samt Zugang, Öffnungszeiten und Sperrzeiten löschen.
const halleIds: string[] = [];

test.afterEach(async ({ browser }) => {
  await closeContexts(browser);
  for (const id of halleIds.splice(0)) {
    await query("delete from venue_closures where venue_id = $1", [id]);
    await query("delete from venue_opening_hours where venue_id = $1", [id]);
    await query("delete from venue_access where venue_id = $1", [id]);
    await query("delete from venues where id = $1", [id]);
  }
});

test("Öffnungszeiten und Sperrzeiten pflegen, Aufforderung bei Zeiten auf Anfrage", async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await newUser(page, "kal");
  const boss = await userIdByEmail(`kal-${run}@test.local`);
  const [v] = await query<{ id: string }>("insert into venues (name, city, is_partner, active) values ($1, 'Essen', true, false) returning id", [`E2E Kalenderhalle ${run}`]);
  halleIds.push(v.id);
  await query("insert into venue_access (venue_id, user_id, status, assigned_at) values ($1, $2, 'active', now())", [v.id, boss]);
  page.on("dialog", (d) => d.accept());

  // Aufforderung auf der Hallenseite, Link zur Pflege
  await page.goto("/halle");
  await expect(page.getByTestId("zeiten-aufforderung")).toContainText("Zeiten auf Anfrage");
  await clickReady(page.getByTestId("zeiten-link"));
  await expect(page).toHaveURL(/\/halle\/kalender/);
  await expect(page.getByTestId("auf-anfrage")).toBeVisible();
  await page.waitForLoadState("networkidle");

  // Ein Tag ohne Haken zeigt keine Zeiten; mit Haken erscheinen sie
  await expect(page.locator(`#von-${v.id}-6`)).toHaveCount(0);
  await page.locator(`#open-${v.id}-6`).check();
  await expect(page.locator(`#von-${v.id}-6`)).toBeVisible();
  await expect(page.getByTestId("vorschlag-6")).toContainText("Vorschlag"); // Vorbelegung 16:00 bis 22:00 ist als Vorschlag gekennzeichnet (Backlog 353)
  await page.locator(`#von-${v.id}-6`).fill("15:00");
  await expect(page.getByTestId("vorschlag-6")).toHaveCount(0); // eigene Zeiten: kein Hinweis mehr
  await page.locator(`#open-${v.id}-6`).uncheck();
  await expect(page.locator(`#von-${v.id}-6`)).toHaveCount(0);

  // Die Komfort-Taste gibt es erst mit geöffnetem Montag und gültigen Zeiten
  await expect(page.getByTestId("werktage-taste")).toHaveCount(0);

  // Fehler am Feld: Ende vor Beginn, nichts gespeichert
  await page.locator(`#open-${v.id}-1`).check();
  await page.locator(`#von-${v.id}-1`).fill("17:00");
  await page.locator(`#bis-${v.id}-1`).fill("16:00");
  await clickReady(page.getByRole("button", { name: "Öffnungszeiten speichern" }));
  await expect(page.getByText("Die Halle muss nach dem Öffnen schließen.")).toBeVisible();
  expect(await query("select 1 from venue_opening_hours where venue_id = $1", [v.id])).toHaveLength(0);

  // Montag 17:00 bis 21:30; die Taste übernimmt die Zeiten auf Dienstag bis Freitag (Tastatur, Fokus bleibt am Knopf, Rückmeldung als Status)
  await page.locator(`#bis-${v.id}-1`).fill("21:30");
  const taste = page.getByTestId("werktage-taste");
  await expect(taste).toBeVisible();
  expect((await taste.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await expect(page.getByText("Ersetzt die Zeiten von Dienstag bis Freitag")).toBeVisible();
  await taste.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("werktage-meldung")).toContainText("Dienstag bis Freitag haben jetzt die Zeiten von Montag (17:00 bis 21:30). Noch nicht gespeichert");
  await expect(taste).toBeFocused();
  for (const n of [2, 3, 4, 5]) {
    await expect(page.locator(`#open-${v.id}-${n}`)).toBeChecked();
    await expect(page.locator(`#von-${v.id}-${n}`)).toHaveValue("17:00");
    await expect(page.locator(`#bis-${v.id}-${n}`)).toHaveValue("21:30");
  }
  await expect(page.locator(`#open-${v.id}-7`)).not.toBeChecked(); // Samstag und Sonntag bleiben unberührt
  expect(await query("select 1 from venue_opening_hours where venue_id = $1", [v.id])).toHaveLength(0); // noch nicht gespeichert

  // Speichern: dazu Samstag 10:00 bis Mitternacht
  await page.locator(`#open-${v.id}-6`).check();
  await page.locator(`#von-${v.id}-6`).fill("10:00");
  await page.locator(`#bis-${v.id}-6`).fill("00:00");
  await clickReady(page.getByRole("button", { name: "Öffnungszeiten speichern" }));
  await expect(page.getByRole("status").filter({ hasText: "Gespeichert" })).toBeVisible();
  expect(await query("select weekday, opens_min, closes_min from venue_opening_hours where venue_id = $1 order by weekday", [v.id])).toEqual([
    ...[1, 2, 3, 4, 5].map((weekday) => ({ weekday, opens_min: 1020, closes_min: 1290 })),
    { weekday: 6, opens_min: 600, closes_min: 1440 },
  ]);
  // Nach dem Speichern: eine neue Änderung und die Taste löschen die alte Meldung "Gespeichert." (sie gilt nicht mehr)
  await page.locator(`#bis-${v.id}-1`).fill("22:00");
  await expect(page.getByText("Gespeichert.", { exact: true })).toHaveCount(0);
  await clickReady(taste);
  await expect(page.getByTestId("werktage-meldung")).toContainText("Noch nicht gespeichert");
  await expect(page.getByText("Gespeichert.", { exact: true })).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId("auf-anfrage")).toHaveCount(0);
  await expect(page.locator(`#von-${v.id}-1`)).toHaveValue("17:00");
  await page.goto("/halle");
  await expect(page.getByTestId("zeiten-aufforderung")).toHaveCount(0);
  await clickReady(page.getByTestId("kalender-link")); // die Seite ist von /halle aus auch ohne Aufforderung erreichbar
  await expect(page).toHaveURL(/\/halle\/kalender/);
  await expect(page.getByRole("group", { name: "Montag" })).toBeVisible();
  await page.waitForLoadState("networkidle");

  // Sperrzeit eintragen, sehen, entfernen
  await expect(page.getByTestId("keine-sperren")).toBeVisible();
  await page.locator(`#sperre-von-${v.id}`).fill("2030-05-04T10:00");
  await page.locator(`#sperre-bis-${v.id}`).fill("2030-05-04T12:00");
  await clickReady(page.getByRole("button", { name: "Sperrzeit eintragen" }));
  await expect(page.getByTestId("sperren").locator("li")).toHaveCount(1);
  expect(await query("select 1 from venue_closures where venue_id = $1", [v.id])).toHaveLength(1);
  await clickReady(page.getByRole("button", { name: "Entfernen" }));
  await expect(page.getByTestId("keine-sperren")).toBeVisible();
  expect(await query("select 1 from venue_closures where venue_id = $1", [v.id])).toHaveLength(0);

  // Handy: kein Überlauf, Bedienelemente mindestens 44 px
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  for (const ziel of [page.getByRole("button", { name: "Öffnungszeiten speichern" }), page.getByRole("button", { name: "Sperrzeit eintragen" }), page.locator(`#von-${v.id}-1`)]) {
    expect((await ziel.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
});

test("ohne Hallenzugang: keine Seite, keine Formulare", async ({ browser }) => {
  const page = await (await browser.newContext()).newPage();
  await newUser(page, "kalfremd");
  await page.goto("/halle/kalender");
  // Ohne Hallenzugang gibt es die Seite nicht: 404 (oder im Turnier-Betrieb "Kommt bald" durch das Gate); nie die Formulare
  await expect(page.getByRole("heading", { name: "Öffnungszeiten und Sperrzeiten" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Öffnungszeiten speichern" })).toHaveCount(0);
});
