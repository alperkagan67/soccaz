import { expect, test } from "@playwright/test";
import { setupLobby, clickWhenReady, clickReady } from "./flows";
import { closeContexts, closeTestDb, createTeam, devLogin, newUser, run } from "./helpers";
import { query, seedAdmin, seedOwner, startMatchNow } from "./helpers-db";

test.describe.configure({ mode: "serial" });

test.afterEach(async ({ browser }) => {
  await closeContexts(browser);
});
test.afterAll(async () => {
  await closeTestDb();
});

async function adminPage(browser: import("@playwright/test").Browser, key: string, next = "/admin", owner = false) {
  await (owner ? seedOwner(key) : seedAdmin(key));
  const page = await (await browser.newContext()).newPage();
  await devLogin(page, `${key}-${run}@test.local`, `Admin ${key}`, next);
  return page;
}

test("Admin: Zugriff nur mit Berechtigung", async ({ browser }) => {
  const player = await (await browser.newContext()).newPage();
  await newUser(player, "ad1p");
  await player.goto("/admin");
  await expect(player).toHaveURL(/\/app\?hinweis=keine-berechtigung$/);
  await player.goto("/admin/nutzer");
  await expect(player).toHaveURL(/\/app\?hinweis=keine-berechtigung$/);
  await expect(player.getByRole("link", { name: "Admin", exact: true })).toHaveCount(0);

  // Admin 2 (role admin ohne is_owner): Übersicht, Nutzer, Protokoll, Moderation; KEINE Finanzen, Einstellungen (Vertrag 009 AC-1)
  const admin = await adminPage(browser, "ad1a");
  const nav = (p: import("@playwright/test").Page) => p.getByRole("navigation", { name: "Admin-Bereich" });
  await expect(nav(admin).getByRole("link", { name: "Nutzer" })).toBeVisible();
  await expect(nav(admin).getByRole("link", { name: "Protokoll" })).toBeVisible();
  await expect(nav(admin).getByRole("link", { name: "Moderation" })).toBeVisible();
  for (const name of ["Finanzen", "Einstellungen"]) await expect(nav(admin).getByRole("link", { name })).toHaveCount(0);
  for (const url of ["/admin/finanzen", "/admin/einstellungen"]) {
    await admin.goto(url);
    await expect(admin).toHaveURL(/\/app\?hinweis=keine-berechtigung$/);
  }

  // Admin 1 (role admin mit is_owner): zusätzlich Finanzen, Einstellungen
  const owner = await adminPage(browser, "ad1o", "/admin", true);
  for (const name of ["Nutzer", "Protokoll", "Finanzen", "Einstellungen"]) await expect(nav(owner).getByRole("link", { name })).toBeVisible();
  await expect(nav(owner).getByRole("link", { name: "Codes" })).toHaveCount(0); // Rabattcodes entfallen (012 M6a)
  await owner.goto("/admin/einstellungen");
  await expect(owner).toHaveURL(/\/admin\/einstellungen/);
});

test("Admin: Streitfall erscheint als Aufgabe, Spiele-Liste", async ({ browser }) => {
  const { a, b, matchId, nameA } = await setupLobby(browser, "ad2");
  await startMatchNow(matchId);
  await a.goto(`/spiele/${matchId}`);
  await expect(async () => {
    await a.getByRole("button", { name: "Ergebnis melden" }).click();
    await expect(a.getByText(/Gemeldetes Ergebnis/)).toBeVisible({ timeout: 3000 });
  }).toPass({ timeout: 20_000 });
  await b.goto(`/spiele/${matchId}`);
  await b.getByRole("button", { name: "Widersprechen" }).click();
  await b.getByLabel(/Warum stimmt das Ergebnis nicht/).fill("Falsches Ergebnis");
  await clickWhenReady(b, "Widerspruch senden");
  await expect(b.getByText("Das Ergebnis ist strittig").first()).toBeVisible();

  const admin = await adminPage(browser, "ad2adm");
  await expect(admin.getByText(new RegExp(`Streitfall: ${nameA}`))).toBeVisible();
  await expect(admin.getByText(/Falsches Ergebnis/)).toBeVisible();
  // Die Aufgabe führt zum Spiel mit der Entscheidungsmaske
  await admin.getByRole("link", { name: new RegExp(`Streitfall: ${nameA}`) }).click();
  await expect(admin.getByText("Plattform-Entscheidung")).toBeVisible();

  await admin.goto(`/admin/spiele?q=${encodeURIComponent(nameA)}&status=disputed`);
  await expect(admin.getByText(nameA).first()).toBeVisible();
  await expect(admin.locator("li").getByText(/Strittig/).first()).toBeVisible();
  await admin.goto(`/admin/spiele?q=${encodeURIComponent(nameA)}&status=cancelled`);
  await expect(admin.getByText("Keine Spiele gefunden.")).toBeVisible();
});

test("Admin: Nutzer sperren, Rolle ändern, Profi-Badge, Protokoll", async ({ browser }) => {
  const victim = await (await browser.newContext()).newPage();
  await newUser(victim, "ad3v");
  const email = `ad3v-${run}@test.local`;

  const admin = await adminPage(browser, "ad3a", "/admin/nutzer", true); // Rollen vergibt nur Admin 1 (Vertrag 009 AC-1)
  await admin.getByLabel("Name oder E-Mail").fill(email);
  await admin.getByRole("button", { name: "Filtern" }).click();
  const card = admin.getByTestId(`user-${email}`);
  await expect(card).toBeVisible();

  // Profi-Badge
  await clickReady(card.getByRole("button", { name: "Profi-Badge geben" }));
  await expect(card.getByText("Profi", { exact: true })).toBeVisible();

  // Sperren mit Grund
  await clickReady(card.getByRole("button", { name: "Sperren" }));
  await admin.getByRole("dialog").getByLabel("Grund (wird protokolliert)").fill("Beleidigung im Chat");
  await clickReady(admin.getByRole("dialog").getByRole("button", { name: "Nutzer jetzt sperren" }));
  await expect(card.getByText("Gesperrt")).toBeVisible();

  // Das gesperrte Konto kommt nicht mehr in geschützte Bereiche und sieht einen Hinweis
  await victim.goto("/app");
  await expect(victim).toHaveURL(/\/anmelden/);
  await expect(victim.getByText(/Dein Konto ist gesperrt/)).toBeVisible();

  // Entsperren: auch mit Grund (Vertrag 009 AC-8); ohne Grund bleibt die Bestätigung gesperrt
  await clickReady(card.getByRole("button", { name: "Entsperren" }));
  await expect(admin.getByRole("dialog").getByRole("button", { name: "Sperre aufheben" })).toBeDisabled();
  await admin.getByRole("dialog").getByLabel("Grund (wird protokolliert)").fill("Fall geklärt");
  await clickReady(admin.getByRole("dialog").getByRole("button", { name: "Sperre aufheben" }));
  await expect(card.getByText("Gesperrt")).toHaveCount(0);
  await victim.goto("/app");
  await expect(victim).toHaveURL(/\/app$/);

  // Rolle ändern
  // (die Teilrolle finance entfällt mit Vertrag 009 v4: vergeben werden nur Spieler und Admin; ihre Rechte prüft "Zugriff nur mit Berechtigung")
  await expect(card.getByLabel("Rolle").locator("option")).toHaveText(["Spieler", "Plattform-Admin"]);
  await card.getByLabel("Rolle").selectOption("admin");
  await expect.poll(async () => (await query<{ role: string }>("select role from users where email = $1", [email]))[0].role).toBe("admin");
  await card.getByLabel("Rolle").selectOption("player");
  await expect.poll(async () => (await query<{ role: string }>("select role from users where email = $1", [email]))[0].role).toBe("player");

  // Admins können nicht gesperrt werden
  await seedAdmin("ad3x");
  await admin.getByLabel("Name oder E-Mail").fill(`ad3x-${run}@test.local`);
  await admin.getByRole("button", { name: "Filtern" }).click();
  const adminCard = admin.getByTestId(`user-ad3x-${run}@test.local`);
  await clickReady(adminCard.getByRole("button", { name: "Sperren" }));
  await admin.getByRole("dialog").getByLabel("Grund (wird protokolliert)").fill("Test");
  await clickReady(admin.getByRole("dialog").getByRole("button", { name: "Nutzer jetzt sperren" }));
  await expect(adminCard.getByText(/Plattform-Admins können nicht gesperrt werden/)).toBeVisible();
  await clickReady(admin.getByRole("dialog").getByRole("button", { name: "Abbrechen" }));

  // Protokoll enthält Sperre mit Grund
  await admin.goto(`/admin/protokoll?action=user.&q=${encodeURIComponent("Admin ad3a")}`);
  await expect(admin.getByText("user.ban").first()).toBeVisible();
  await admin.getByText("Vorher und nachher").first().click();
  const audit = await query<{ after: { reason: string } }>("select after from audit_log where action = 'user.ban' and entity_id = (select id::text from users where email = $1)", [email]);
  expect(audit[0].after.reason).toBe("Beleidigung im Chat");
  const aufgehoben = await query<{ after: { reason: string } }>("select after from audit_log where action = 'user.unban' and entity_id = (select id::text from users where email = $1)", [email]);
  expect(aufgehoben[0].after.reason).toBe("Fall geklärt");
});

test("Admin: Team verifizieren und zusammenführen", async ({ browser }) => {
  const u1 = await (await browser.newContext()).newPage();
  const u2 = await (await browser.newContext()).newPage();
  await newUser(u1, "ad4a");
  await newUser(u2, "ad4b");
  const nameA = `Dublette ${run}`;
  const nameB = `Original ${run}`;
  await createTeam(u1, nameA);
  await createTeam(u2, nameB);
  const slugA = (await query<{ slug: string }>("select slug from teams where name = $1", [nameA]))[0].slug;
  const slugB = (await query<{ slug: string }>("select slug from teams where name = $1", [nameB]))[0].slug;

  const admin = await adminPage(browser, "ad4adm", "/admin/teams");
  await admin.getByPlaceholder("Name oder Stadt").fill(`${run}`);
  await admin.getByRole("button", { name: "Suchen" }).click();
  const cardA = admin.getByTestId(`team-${slugA}`);
  await expect(cardA).toBeVisible();

  await clickReady(cardA.getByRole("button", { name: "Verifizieren" }));
  await expect(cardA.getByText("Verifiziert")).toBeVisible();

  admin.once("dialog", (d) => d.accept());
  await cardA.getByLabel("Zusammenführen mit").selectOption({ label: nameB });
  await clickReady(cardA.getByRole("button", { name: "Zusammenführen" }));
  await expect(admin.getByTestId(`team-${slugA}`)).toHaveCount(0);

  // Mitglied von A ist jetzt im Team B, Team A existiert nicht mehr
  const members = await query<{ email: string }>("select u.email from team_members m join users u on u.id = m.user_id join teams t on t.id = m.team_id where t.slug = $1 order by u.email", [slugB]);
  expect(members.map((m) => m.email)).toEqual([`ad4a-${run}@test.local`, `ad4b-${run}@test.local`]);
  expect(await query("select 1 from teams where slug = $1", [slugA])).toHaveLength(0);
  const merged = await query<{ n: number }>("select count(*)::int n from audit_log where action = 'team.merge'");
  expect(merged[0].n).toBeGreaterThan(0);

  // Teams, die gegeneinander gespielt haben, lassen sich nicht zusammenführen
  const m = await setupLobby(browser, "ad4m");
  await admin.getByPlaceholder("Name oder Stadt").fill("AD4M");
  await admin.getByRole("button", { name: "Suchen" }).click();
  const slugHome = (await query<{ slug: string }>("select slug from teams where name = $1", [m.nameA]))[0].slug;
  const card = admin.getByTestId(`team-${slugHome}`);
  admin.once("dialog", (d) => d.accept());
  await card.getByLabel("Zusammenführen mit").selectOption({ label: m.nameB });
  await clickReady(card.getByRole("button", { name: "Zusammenführen" }));
  await expect(card.getByText(/gegeneinander gespielt/)).toBeVisible();
});
