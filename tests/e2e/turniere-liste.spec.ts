import { expect, test } from "@playwright/test";
import { clickReady } from "./flows";
import { closeContexts, createTeam, devLogin, newUser, onboard, run } from "./helpers";
import { query, seedUserRole } from "./helpers-db";
import { axeMelden } from "./axe-meldung";

// 013 M3 PR 2: Turnierliste. "Team anmelden" sieht nur ein Captain bei offener Anmeldung; Gäste und Spieler ohne eigenes Team lesen "Nur Captains melden Teams an". Der Server entscheidet beim Anmelden (Integration tournament-register-captain).
test.afterAll(async ({ browser }) => {
  await closeContexts(browser);
});

test("Turnierliste: Team anmelden nur für Captains, Gast und Spieler sehen den Hinweis", async ({ browser }, testInfo) => {
  const orgPage = await (await browser.newContext()).newPage();
  await newUser(orgPage, "tl0");
  const org = (await query<{ id: string }>("select id from users where email = $1", [`tl0-${run}@test.local`]))[0].id;
  const name = `Listen-Cup ${run}`;
  const [t] = await query<{ id: string }>(
    `insert into tournaments (organizer_id, name, city, starts_on, format, max_teams, total_cents, hourly_cents, duration_min, status, registration_deadline, starts_at, is_private)
     values ($1, $2, 'Essen', (now() + interval '5 days')::date, 'knockout', 4, 16000, 8000, 120, 'registration', now() + interval '3 days', now() + interval '5 days', false) returning id`,
    [org, name],
  );
  const row = (page: import("@playwright/test").Page) => page.getByTestId("tournament-row").filter({ hasText: name });

  // Gast
  const guest = await (await browser.newContext()).newPage();
  await guest.goto("/turniere?city=Essen");
  await expect(row(guest)).toBeVisible({ timeout: 60_000 });
  await expect(row(guest).getByTestId("tournament-captains-only")).toHaveText("Nur Captains melden Teams an");
  await expect(row(guest).getByTestId("tournament-register")).toHaveCount(0);

  // angemeldeter Spieler ohne Team
  const player = await (await browser.newContext()).newPage();
  await newUser(player, "tl1");
  await player.goto("/turniere?city=Essen");
  await expect(row(player).getByTestId("tournament-captains-only")).toBeVisible({ timeout: 60_000 });
  await expect(row(player).getByTestId("tournament-register")).toHaveCount(0);

  // Captain (Team-Admin)
  const captain = await (await browser.newContext()).newPage();
  await newUser(captain, "tl2");
  await createTeam(captain, `Listen FC ${run}`);
  await captain.goto("/turniere?city=Essen");
  const register = row(captain).getByTestId("tournament-register");
  await expect(register).toBeVisible({ timeout: 60_000 });
  await expect(row(captain).getByTestId("tournament-captains-only")).toHaveCount(0);
  await axeMelden(captain, testInfo, "Turnierliste als Captain");
  await register.click();
  await expect(captain).toHaveURL(new RegExp(`/turniere/${t.id}$`));
});

// Turnier anlegen: Hauptknopf oben auf /turniere für freigeschaltete Veranstalter (Backlog 365/366), der Weg bleibt auch ohne abgeschlossenes Willkommen erhalten (next), nur interne Ziele.
test("Turnier anlegen: eingerichteter Veranstalter erreicht den Assistenten mit zwei Klicks; nicht Freigeschaltete und Gäste sehen keinen Knopf, aber den Weg zur Kontaktseite", async ({ browser }) => {
  const orga = await (await browser.newContext()).newPage();
  await seedUserRole("tao", "player", "Veranstalter tao");
  await query("update users set is_organizer = true where email = $1", [`tao-${run}@test.local`]);
  await devLogin(orga, `tao-${run}@test.local`, "Veranstalter tao", "/turniere");
  await orga.waitForURL(/\/turniere$/);
  const knopf = orga.getByTestId("turnier-anlegen");
  await expect(knopf).toBeVisible();
  await expect(orga.getByTestId("veranstalter-hinweis")).toHaveCount(0);
  // der Knopf steht vor dem Filter (ganz oben)
  const knopfY = (await knopf.boundingBox())!.y;
  const filterY = (await orga.getByLabel("Stadt").boundingBox())!.y;
  expect(knopfY).toBeLessThan(filterY);
  await clickReady(knopf);
  await expect(orga).toHaveURL(/\/app\/turniere\/neu$/);
  await expect(orga.getByRole("heading", { name: "Turnier anlegen" })).toBeVisible();

  // nicht freigeschaltet: kein Knopf, Hinweis mit Link zur Kontaktseite
  const spieler = await (await browser.newContext()).newPage();
  await newUser(spieler, "tan");
  await spieler.goto("/turniere");
  await expect(spieler.getByTestId("turnier-anlegen")).toHaveCount(0);
  await expect(spieler.getByTestId("veranstalter-hinweis").getByRole("link", { name: "So wirst du Veranstalter" })).toHaveAttribute("href", "/kontakt");
  // 640: die Tippfläche des Links ist mindestens 44 px hoch
  expect((await spieler.getByTestId("veranstalter-hinweis").getByRole("link", { name: "So wirst du Veranstalter" }).boundingBox())!.height).toBeGreaterThanOrEqual(44);

  // Gast: ebenfalls kein Knopf
  const gast = await (await browser.newContext()).newPage();
  await gast.goto("/turniere");
  await expect(gast.getByTestId("turnier-anlegen")).toHaveCount(0);
  await expect(gast.getByTestId("veranstalter-hinweis")).toBeVisible();
});

test("Turnier anlegen: Veranstalter mit offenem Willkommen sieht den Knopf, geht durch das Willkommen und landet im Assistenten; ein fremdes Ziel in next wird nicht befolgt", async ({ browser }) => {
  test.setTimeout(240_000); // zwei Durchläufe durch das Willkommen auf dem Entwicklungsserver (Übersetzung der Seiten)
  const neu = await (await browser.newContext()).newPage();
  await seedUserRole("taf", "player", "Veranstalter taf");
  await query("update users set is_organizer = true, onboarded_at = null, age_confirmed_at = null, terms_accepted_at = null where email = $1", [`taf-${run}@test.local`]);
  await devLogin(neu, `taf-${run}@test.local`, "Veranstalter taf", "/turniere");
  await neu.waitForURL(/\/turniere$/);
  await neu.goto("/turniere");
  await clickReady(neu.getByTestId("turnier-anlegen"));
  await expect(neu).toHaveURL(/\/willkommen\?next=%2Fapp%2Fturniere%2Fneu$/);
  await onboard(neu, "1995-05-05");
  await expect(neu).toHaveURL(/\/app\/turniere\/neu$/); // zurück zum Ziel, nicht auf /app

  // Open-Redirect: ein fremdes next wird nach dem Willkommen nicht befolgt (der Server prüft safeInternalPath)
  const fremd = await (await browser.newContext()).newPage();
  await seedUserRole("tag", "player", "Spieler tag");
  await query("update users set onboarded_at = null, age_confirmed_at = null, terms_accepted_at = null where email = $1", [`tag-${run}@test.local`]);
  await devLogin(fremd, `tag-${run}@test.local`, "Spieler tag", "/willkommen?next=https%3A%2F%2Fevil.example%2Fx");
  await onboard(fremd, "1995-05-05");
  await expect(fremd).toHaveURL(/\/app$/);
});
