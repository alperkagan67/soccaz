import { expect, test } from "@playwright/test";
import { closeContexts, createTeam, devLogin, futureLocal, newUser, run, seedUser, testDb } from "./helpers";
import { oeffneHallenSeiteMit } from "./helpers-hallen";
import { query, seedAdmin } from "./helpers-db";
import { clickWhenReady, clickReady } from "./flows";

test.describe.configure({ mode: "serial" });
test.setTimeout(120_000);

test.afterEach(async ({ browser }) => {
  await closeContexts(browser);
});

// kleines gültiges PNG (1x1), reicht für den Upload-Test
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");

async function userId(email: string) {
  return (await query<{ id: string }>("select id from users where email = $1", [email]))[0].id;
}

test("Rechtstexte, Fußzeile, robots und sitemap", async ({ page }) => {
  for (const [path, heading] of [["/impressum", "Impressum"], ["/datenschutz", "Datenschutzerklärung"], ["/agb", "Allgemeine Geschäftsbedingungen"], ["/hausordnung", "Hausordnung"]] as const) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();
    await expect(page.getByRole("note")).toContainText("Entwurf");
  }
  await page.goto("/");
  await expect(page.getByRole("navigation", { name: "Rechtliches" }).getByRole("link", { name: "Datenschutz" })).toBeVisible();
  const robots = await page.request.get("/robots.txt");
  expect(await robots.text()).toContain("Disallow: /admin");
  const sitemap = await page.request.get("/sitemap.xml");
  expect(sitemap.status()).toBe(200);
  expect(await sitemap.text()).toContain("/rangliste");
});

test("Kommentare: schreiben, melden, automatisch ausblenden, Moderation stellt wieder her", async ({ browser }) => {
  const owner = await (await browser.newContext()).newPage();
  const author = await (await browser.newContext()).newPage();
  const reporter = await (await browser.newContext()).newPage();
  await newUser(owner, "kmo");
  await newUser(author, "kma");
  await newUser(reporter, "kmr");
  const teamName = `Kommentar ${run}`;
  await createTeam(owner, teamName);
  const teamUrl = owner.url();

  await author.goto(teamUrl);
  await author.getByLabel("Dein Kommentar").fill(`Tolles Team ${run}`);
  await clickWhenReady(author, "Senden");
  await expect(author.getByText(`Tolles Team ${run}`)).toBeVisible();
  await expect(author.getByRole("button", { name: "Löschen" })).toBeVisible(); // eigener Kommentar

  // zwei Meldungen direkt in der Datenbank, die dritte über die Oberfläche
  const commentId = (await query<{ id: string }>("select id from comments where body = $1", [`Tolles Team ${run}`]))[0].id;
  for (const key of ["rep1", "rep2"]) {
    const id = await seedUser(key);
    await testDb().query("insert into comment_reports (comment_id, reporter_id, reason) values ($1, $2, 'Spam')", [commentId, id]);
  }
  await reporter.goto(teamUrl);
  await reporter.getByRole("button", { name: "Melden", exact: true }).click();
  await reporter.getByLabel("Grund der Meldung").fill("beleidigend");
  await clickReady(reporter.getByRole("listitem").filter({ hasText: `Tolles Team ${run}` }).getByRole("button", { name: "Senden" }));
  // die dritte Meldung blendet den Kommentar sofort aus
  await expect(reporter.getByText(`Tolles Team ${run}`)).toHaveCount(0);

  // Moderation
  await seedAdmin("kmmod"); // Moderation hat jetzt nur noch die Rolle admin (Teilrolle moderator entfällt, Vertrag 009 v4)
  const mod = await (await browser.newContext()).newPage();
  await devLogin(mod, `kmmod-${run}@test.local`, "Moderator");
  await expect(mod).toHaveURL(/\/app$/);
  await mod.goto("/admin/moderation");
  const item = mod.getByTestId("moderation-item").filter({ hasText: `Tolles Team ${run}` });
  await expect(item).toBeVisible();
  await expect(item).toContainText("3 Meldungen");
  await clickReady(item.getByRole("button", { name: "Wieder anzeigen" }));
  await expect(item).toHaveCount(0);
  await reporter.reload();
  await expect(reporter.getByText(`Tolles Team ${run}`)).toBeVisible();

  // normale Spieler kommen nicht in die Moderation
  await reporter.goto("/admin/moderation");
  await expect(reporter).toHaveURL(/\/app\?hinweis=keine-berechtigung$/);
});

test("Einstellungen: Profil, privates Profil, Profilbild, Datenexport, Konto löschen", async ({ browser }) => {
  const page = await (await browser.newContext()).newPage();
  await newUser(page, "set");
  const email = `set-${run}@test.local`;
  const id = await userId(email);

  await page.goto("/app/einstellungen/profil");
  await page.getByLabel("Name", { exact: true }).fill(`Neuer Name ${run}`);
  await page.getByLabel("Position").selectOption("Torwart");
  await page.getByLabel("Für angemeldete Mitglieder sichtbar").uncheck();
  await clickWhenReady(page, "Profil speichern");
  await expect(page.getByText("Gespeichert.")).toBeVisible();

  // privat: Fremde sehen nichts, man selbst schon
  const anon = await (await browser.newContext()).newPage();
  await anon.goto(`/spieler/${id}`);
  await expect(anon).toHaveURL(new RegExp("/anmelden")); // Gäste: Anmeldung (AC-17, Entscheid t2q 2026-11-24)
  const fremd = await (await browser.newContext()).newPage();
  await newUser(fremd, "kfremd");
  await fremd.goto(`/spieler/${id}`);
  await expect(fremd.getByText("Dieses Profil ist nicht öffentlich.")).toBeVisible();
  await page.goto(`/spieler/${id}`);
  await expect(page.getByRole("heading", { name: `Neuer Name ${run}` })).toBeVisible();
  await expect(page.getByText(/Dein Profil ist privat/)).toBeVisible();

  // Profilbild
  await page.goto("/app/einstellungen/profil");
  await page.waitForLoadState("networkidle"); // erst wenn die Seite bedienbar ist
  await page.getByLabel("Profilbild ändern").setInputFiles({ name: "bild.png", mimeType: "image/png", buffer: PNG });
  await expect(page.getByAltText("Dein Profilbild")).toBeVisible({ timeout: 15_000 });
  const src = await page.getByAltText("Dein Profilbild").getAttribute("src");
  const image = await page.request.get(src!);
  expect(image.status()).toBe(200);
  expect(image.headers()["content-type"]).toBe("image/webp");

  // Kein Bild: abgelehnt
  await page.getByLabel("Profilbild ändern").setInputFiles({ name: "x.png", mimeType: "image/png", buffer: Buffer.from("kein bild") });
  await expect(page.getByRole("alert").filter({ hasText: /gelesen|Erlaubt/ })).toBeVisible();

  // Export
  const exported = await page.request.get("/api/mein-konto/export");
  expect(exported.status()).toBe(200);
  expect(exported.headers()["content-disposition"]).toContain("attachment");
  expect((await exported.json()).user.email).toBe(email);
  expect((await anon.request.get("/api/mein-konto/export")).status()).toBe(401);

  // Löschen: eigene Seite, Bestätigung nötig
  await page.goto("/app/einstellungen");
  await clickReady(page.getByRole("link", { name: /Konto löschen/ }));
  await expect(page).toHaveURL(/\/app\/einstellungen\/konto-loeschen$/);
  await clickWhenReady(page, "Konto endgültig löschen");
  await expect(page.getByText("Bitte tippe LÖSCHEN zur Bestätigung.")).toBeVisible();
  await page.getByLabel(/Tippe LÖSCHEN/).fill("LÖSCHEN");
  await clickWhenReady(page, "Konto endgültig löschen");
  await expect(page).toHaveURL(/\/\?konto=geloescht|\/$/);
  const [row] = await query<{ name: string; email: string }>("select name, email from users where id = $1", [id]);
  expect(row.name).toBe("Gelöschter Nutzer");
  expect(row.email).toContain("geloescht");
  // mit der alten Adresse entsteht ein neues, leeres Konto
  await page.goto("/app");
  await expect(page).toHaveURL(/\/anmelden/);
});

// Welle 2 (Formulare vor der Hydration, Backlog 224): Profil-, Konto-löschen- und Einstellungsformular enthalten personenbezogene Felder (Name, Geburtsdatum, Spitzname ...). Ein Klick vor der Hydration darf sie nie
// als GET in Adresse, Server-Log und Referrer legen: das vom Server gelieferte Formular muss `method="POST"` und die Kennung der Server-Aktion tragen (der Browser sendet es dann nativ als POST).
// @pre-hydration: der Klick VOR der Hydration ist der Test (Wächter tests/unit/e2e-click-guard.test.ts zählt diese Marker)
test("Einstellungen vor der Hydration: Profil, Konto löschen und Einstellungen senden nativ POST, nie GET mit Feldern", async ({ browser }) => {
  const page = await (await browser.newContext()).newPage();
  await newUser(page, "fw2");
  // die Formulare liegen auf drei Unterseiten
  let html = "";
  for (const bereich of ["profil", "konto-loeschen", "benachrichtigungen"]) html += await (await page.context().request.get(`/app/einstellungen/${bereich}`)).text();
  // ALLE <form>-Tags des Server-HTML: jedes mit Eingabefeldern sendet nativ POST (nie GET mit Feldern in der Adresse); mindestens drei (Profil, Konto löschen, Einstellungen)
  const forms = [...html.matchAll(/<form[^>]*>[\s\S]*?<\/form>/g)].map((m) => m[0]);
  const mitFeldern = forms.filter((x) => /<(input|select|textarea)\b/.test(x.replace(/<input[^>]*type="hidden"[^>]*>/g, "")));
  expect(mitFeldern.length, "Formulare mit Eingabefeldern").toBeGreaterThanOrEqual(3);
  for (const x of mitFeldern) {
    expect(x.slice(0, x.indexOf(">") + 1)).toMatch(/\bmethod="POST"/);
    expect(x).toContain('name="$ACTION_');
    expect(x).not.toContain("javascript:throw");
  }
  for (const knopf of ["Profil speichern", "Konto endgültig löschen", "Benachrichtigungen speichern"]) expect(forms.filter((x) => x.includes(`>${knopf}</button>`)).length, knopf).toBeGreaterThan(0);
});

test("Mitspieler gesucht und Spielserie", async ({ browser }) => {
  const poster = await (await browser.newContext()).newPage();
  const captain = await (await browser.newContext()).newPage();
  await newUser(poster, "mp");
  await newUser(captain, "mc");
  await createTeam(captain, `Sucher ${run}`);

  await poster.goto("/mitspieler");
  await poster.getByLabel("Tag").fill(futureLocal(5).slice(0, 10));
  await poster.getByLabel("Hinweis (optional)").fill(`spiele im Tor ${run}`);
  await clickWhenReady(poster, "Eintragen");
  await expect(poster.getByText(`spiele im Tor ${run}`)).toBeVisible();
  // am selben Tag nur einmal
  await poster.getByLabel("Tag").fill(futureLocal(5).slice(0, 10));
  await clickWhenReady(poster, "Eintragen");
  await expect(poster.getByText(/schon eingetragen/)).toBeVisible();

  await captain.goto("/mitspieler");
  const entry = captain.getByRole("listitem").filter({ hasText: `spiele im Tor ${run}` });
  await clickReady(entry.getByRole("button", { name: "Anfragen" }));
  await expect(entry.getByText("Anfrage gesendet.")).toBeVisible();
  await poster.goto("/app/benachrichtigungen");
  await expect(poster.getByText("Ein Team sucht dich")).toBeVisible();

  // Serie: drei Wochen hintereinander
  await captain.goto("/app/suche/neu");
  await captain.getByLabel(/Anstoß/).fill(futureLocal(12));
  await captain.getByLabel("Wiederholen").selectOption("3");
  await clickWhenReady(captain, "Spielsuche erstellen");
  await expect(captain).toHaveURL(/\/suche\/[0-9a-f-]{36}$/);
  const rows = await query<{ starts_at: Date }>(
    "select r.starts_at from match_requests r join teams t on t.id = r.team_id where t.name = $1 order by r.starts_at",
    [`Sucher ${run}`],
  );
  expect(rows).toHaveLength(3);
  expect(rows[1].starts_at.getTime() - rows[0].starts_at.getTime()).toBeGreaterThanOrEqual(7 * 86_400_000 - 3_600_000);
  // mehr als fünf offene Suchen gehen nicht
  await captain.goto("/app/suche/neu");
  await captain.getByLabel(/Anstoß/).fill(futureLocal(40));
  await captain.getByLabel("Wiederholen").selectOption("4");
  await clickWhenReady(captain, "Spielsuche erstellen");
  await expect(captain.getByText(/mehr als 5 offene Spielsuchen/).first()).toBeVisible();
});

test("Hallen: Liste, Seite und Bewertung durch erfahrene Spieler", async ({ browser }) => {
  const { rows } = await testDb().query("insert into venues (name, city, surface) values ($1, 'Essen', 'Kunstrasen') returning id", [`E2E Halle ${run}`]);
  const venueId = rows[0].id as string;
  const rookie = await (await browser.newContext()).newPage();
  const veteran = await (await browser.newContext()).newPage();
  await newUser(rookie, "hr");
  await newUser(veteran, "hv");
  await testDb().query("insert into player_stats (user_id, matches) select id, 4 from users where email = $1", [`hv-${run}@test.local`]);

  expect(await oeffneHallenSeiteMit(rookie, `E2E Halle ${run}`), "Halle in der Liste").toBe(true);
  await expect(rookie.getByRole("link", { name: new RegExp(`E2E Halle ${run}`) })).toBeVisible();
  await rookie.goto(`/hallen/${venueId}`);
  await expect(rookie.getByRole("heading", { name: `E2E Halle ${run}` })).toBeVisible();
  await rookie.getByLabel("Deine Bewertung").fill("Noch kein Spiel");
  await clickWhenReady(rookie, "Senden");
  await expect(rookie.getByText(/schon ein Spiel/)).toBeVisible();

  await veteran.goto(`/hallen/${venueId}`);
  await veteran.getByLabel("Sterne").selectOption("4");
  await veteran.getByLabel("Deine Bewertung").fill("Guter Boden, faire Preise");
  await clickWhenReady(veteran, "Senden");
  await expect(veteran.getByText("Guter Boden, faire Preise")).toBeVisible();
  expect(await oeffneHallenSeiteMit(veteran, `E2E Halle ${run}`), "Halle in der Liste").toBe(true);
  await expect(veteran.getByRole("link", { name: new RegExp(`E2E Halle ${run}`) })).toContainText("4.0");
});

