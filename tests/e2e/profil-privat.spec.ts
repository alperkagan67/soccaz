import { expect, test } from "@playwright/test";
import { closeContexts, newUser, run } from "./helpers";
import { profilFuerMitglieder, query, userIdByEmail } from "./helpers-db";
import { clickReady, waitHydrated } from "./flows";

// Nutzerentscheid 2026-12-04 (C): neue Profile sind privat; der Name bleibt in Listen sichtbar (ohne Link); Mitspieler gesucht bietet die Freigabe für Mitglieder an;
// "In Ranglisten anzeigen" ist eine eigene Einstellung (Wieder-Einschalten mit "mindestens 18"). Konten entstehen über das echte Willkommen (Wahl „Nein, nur ich“).
test.setTimeout(240_000);
test.afterEach(async ({ browser }) => {
  await closeContexts(browser);
});

const NOTIZ = `Notiz privat ${run}`;

test("privates Profil: Name in Spielerliste, Rangliste und Mitspieler gesucht ohne Link; Freigabe für Mitglieder; Abwahl aus den Ranglisten", async ({ browser }) => {
  const privat = await (await browser.newContext()).newPage();
  await newUser(privat, "pvt1"); // Willkommen mit „Nein, nur ich“ (Testhelfer wählt die erste Wahl mit „Nein“)
  const id = await userIdByEmail(`pvt1-${run}@test.local`);
  expect((await query<{ profile_public: boolean; rankings_visible: boolean }>("select profile_public, rankings_visible from users where id = $1", [id]))[0]).toEqual({ profile_public: false, rankings_visible: true });
  await query("insert into player_stats (user_id, matches, goals, elo) values ($1, 12, 5, 9800) on conflict (user_id) do update set matches = 12, goals = 5, elo = 9800", [id]);
  const morgen = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  await query("insert into free_player_posts (user_id, city, day, note) values ($1, 'Essen', $2, $3)", [id, morgen, NOTIZ]);
  const name = "Spieler pvt1";

  // ein anderes Mitglied: sieht den Namen, aber keinen Link zum privaten Profil
  const anderes = await (await browser.newContext()).newPage();
  await newUser(anderes, "pvt2");
  await anderes.goto(`/spieler?q=${encodeURIComponent(name)}`);
  await expect(anderes.getByTestId("person-name").filter({ hasText: name })).toBeVisible();
  await expect(anderes.locator(`main a[href="/spieler/${id}"]`)).toHaveCount(0);
  await anderes.goto("/rangliste");
  await expect(anderes.getByTestId("person-name").filter({ hasText: name }).first()).toBeVisible();
  await expect(anderes.locator(`main a[href="/spieler/${id}"]`)).toHaveCount(0);
  await anderes.goto("/mitspieler");
  const post = anderes.getByRole("listitem").filter({ hasText: NOTIZ });
  await expect(post.getByTestId("person-name")).toHaveText(name);
  await expect(post.getByRole("link", { name })).toHaveCount(0);

  // der Eintragende sieht, was sichtbar wird, und gibt das Profil für Mitglieder frei (nicht für Gäste)
  await privat.goto("/mitspieler");
  const hinweis = privat.getByTestId("mitspieler-hinweis");
  await expect(hinweis).toContainText("ohne Link zu deinem Profil");
  await clickReady(hinweis.getByRole("button", { name: "Profil für angemeldete Mitglieder freigeben" }));
  await expect(hinweis.getByRole("status")).toContainText("jetzt für angemeldete Mitglieder sichtbar");
  expect((await query<{ profile_public: boolean; profile_guest_visible: boolean }>("select profile_public, profile_guest_visible from users where id = $1", [id]))[0]).toEqual({ profile_public: true, profile_guest_visible: false });
  await anderes.goto("/mitspieler");
  await expect(anderes.getByRole("listitem").filter({ hasText: NOTIZ }).getByTestId("person-name")).toHaveAttribute("href", `/spieler/${id}`);

  // Einstellungen: aus den Ranglisten abwählen (kein Häkchen nötig), Name fehlt dann in Spielerliste und Rangliste
  await privat.goto("/app/einstellungen/profil");
  await waitHydrated(privat.getByRole("button", { name: "Profil speichern" }));
  await privat.getByTestId("in-ranglisten").uncheck();
  await clickReady(privat.getByRole("button", { name: "Profil speichern" }));
  await expect(privat.getByText("Gespeichert.").first()).toBeVisible();
  await expect.poll(async () => (await query<{ rankings_visible: boolean }>("select rankings_visible from users where id = $1", [id]))[0].rankings_visible).toBe(false);
  await anderes.goto(`/spieler?q=${encodeURIComponent(name)}`);
  await expect(anderes.getByText("Keine Spieler gefunden.")).toBeVisible();
  await anderes.goto("/rangliste");
  await expect(anderes.getByTestId("person-name").filter({ hasText: name })).toHaveCount(0);

  // Wieder einschalten: nur mit „mindestens 18“ (nicht gespeichert)
  await privat.goto("/app/einstellungen/profil");
  await waitHydrated(privat.getByRole("button", { name: "Profil speichern" }));
  await privat.getByTestId("in-ranglisten").check();
  await expect(privat.getByTestId("rang-18")).toBeVisible();
  await clickReady(privat.getByRole("button", { name: "Profil speichern" }));
  await expect(privat.getByText("bestätige bitte, dass du mindestens 18 bist")).toBeVisible();
  expect((await query<{ rankings_visible: boolean }>("select rankings_visible from users where id = $1", [id]))[0].rankings_visible).toBe(false);
  await privat.getByTestId("rang-18").getByRole("checkbox").check();
  await clickReady(privat.getByRole("button", { name: "Profil speichern" }));
  await expect(privat.getByText("Gespeichert.").first()).toBeVisible();
  await expect.poll(async () => (await query<{ rankings_visible: boolean }>("select rankings_visible from users where id = $1", [id]))[0].rankings_visible).toBe(true);
});

// Security-Delta C: ein reiner Hallenbetreiber (kein Mitgliedsbezug) sieht in der Teamseite keine Links auf Spielerprofile und auf /spieler/<id> weder Name noch Daten.
test("Hallenbetreiber: Teamseite ohne Profil-Links, Profilseite ohne Name", async ({ browser }) => {
  const spieler = await (await browser.newContext()).newPage();
  await newUser(spieler, "hb1");
  const sid = await userIdByEmail(`hb1-${run}@test.local`);
  await profilFuerMitglieder(sid); // freigegeben: ein Mitglied sähe den Link, der Hallenbetreiber nicht
  const [team] = await query<{ id: string; slug: string }>("insert into teams (name, slug, city, created_by) values ($1, $2, 'Essen', $3) returning id, slug", [`HB-Team ${run}`, `e2e-hb-${run}`, sid]);
  await query("insert into team_members (team_id, user_id, role) values ($1, $2, 'admin')", [team.id, sid]);

  const boss = await (await browser.newContext()).newPage();
  await newUser(boss, "hb2");
  const bid = await userIdByEmail(`hb2-${run}@test.local`);
  const [h] = await query<{ id: string }>("insert into venues (name, city, manager_user_id) values ($1, 'Essen', $2) returning id", [`HB-Halle ${run}`, bid]);
  await query("insert into venue_access (venue_id, user_id, status, assigned_at) values ($1, $2, 'active', now())", [h.id, bid]);

  const html = await (await boss.request.get(`/teams/${team.slug}`)).text();
  expect(html, "Teamseite für Hallenbetreiber: Kennung").not.toContain(sid);
  const profilLinks = html.match(/href="\/spieler\/[^"]*"/g) ?? [];
  expect(profilLinks.filter((l) => !l.includes(bid)), "Teamseite für Hallenbetreiber: fremde Profil-Links (der eigene im Benutzermenü ist erlaubt)").toEqual([]);
  const profil = await (await boss.request.get(`/spieler/${sid}`)).text();
  expect(profil).toContain("Dieses Profil ist nicht sichtbar");
  expect(profil).not.toContain("Spieler hb1");
  // Gegenprobe: ein anderes Mitglied sieht den Link und den Namen
  const anderes = await (await browser.newContext()).newPage();
  await newUser(anderes, "hb3");
  await anderes.goto(`/teams/${team.slug}`);
  await expect(anderes.locator(`main a[href="/spieler/${sid}"]`).first()).toBeVisible();
});
