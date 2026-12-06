import { expect, test, type Browser, type Page } from "@playwright/test";
import { clickReady, clickWhenReady } from "./flows";
import { closeContexts, closeTestDb, futureLocal, newUser, run } from "./helpers";
import { alsAltspiel, vollesTeamAnlegen } from "./helpers-team";
import { query, seedCardReady, setPlatformSetting, userIdByEmail } from "./helpers-db";

// Vertrag 012, AC-6/7/20: Scheitert die Abbuchung NACH der Bestätigung beider Captains, muss die Lobby mit Fehlerhinweis und Zahlweg erreichbar bleiben
// (die Spielübersicht, auf die sonst umgeleitet wird, hat beides nicht). Der Zustand entsteht über die Oberfläche (Privatspiel, Link, Einteilung,
// Bereit, echte Bestätigung beider Teams durch den Veranstalter als Captain). Nur die Antwort der Bank (Abbuchungszeile) wird gesetzt: Der Fake-Anbieter
// im Server lehnt vom Browser aus nichts ab. Fake-Pfad wie karte-freigabe.spec.ts.
test.skip(process.env.PAYMENTS_FAKE !== "1", "braucht PAYMENTS_FAKE=1 (nur Tests)");
test.describe.configure({ mode: "serial" });

const slow = expect.configure({ timeout: 40_000 });

test.beforeEach(async () => {
  await setPlatformSetting("payments_enabled", true);
  await setPlatformSetting("card_payments_enabled", true);
});
test.afterEach(async ({ browser }) => {
  await setPlatformSetting("payments_enabled", false);
  await setPlatformSetting("card_payments_enabled", false);
  await closeContexts(browser);
});
test.afterAll(async () => {
  await closeTestDb();
});

async function person(browser: Browser, key: string): Promise<{ key: string; page: Page }> {
  const page = await (await browser.newContext()).newPage();
  await newUser(page, key);
  return { key, page };
}
const idOf = (key: string) => userIdByEmail(`${key}-${run}@test.local`);

/** Die Antwort der Bank auf die Abbuchung (Fenster 90 Minuten): Freigabe nötig oder abgelehnt. */
async function bankAntwort(matchId: string, userId: string, art: "freigabe" | "abgelehnt") {
  await query("insert into payment_profiles (user_id, stripe_customer_id, payment_method_id) values ($1, $2, $3) on conflict (user_id) do nothing", [userId, `cus_e2e_${userId}`, `pm_e2e_${userId}`]);
  await query("update match_participants set card_status = 'failed' where match_id = $1 and user_id = $2", [matchId, userId]);
  await query(
    `insert into payment_charges (match_id, user_id, amount_cents, status, failure_code, grace_until, idempotency_key, payment_intent_id)
     select $1, $2, m.final_share_cents, $3, $4, now() + interval '90 minutes', $5, $6 from matches m where m.id = $1`,
    [matchId, userId, art === "freigabe" ? "requires_action" : "failed", art === "freigabe" ? "authentication_required" : "card_declined", `charge:${matchId}:${userId}`, `pi_e2e_nachbest_${userId.slice(0, 8)}`],
  );
}

test("nach der echten Bestätigung: Betroffene und Captain bleiben in der Lobby, Unbeteiligte sehen die Übersicht", async ({ browser }) => {
  test.setTimeout(600_000);
  const org = await person(browser, "nborg");
  await vollesTeamAnlegen(org.page, org.key, run);
  await org.page.goto("/app/privatspiel/neu");
  await org.page.getByLabel("Anstoß (Datum und Uhrzeit)").fill(futureLocal(6, "19:00")); // langer Vorlauf: die Bestätigung bucht noch nicht ab
  await org.page.getByLabel("Halle und Adresse").fill(`E2E Nachhalle ${run}, Hauptstr. 7`);
  await slow(org.page.getByLabel("Spieler insgesamt")).toHaveValue("10");
  await org.page.getByLabel("Miete als Betrag").check();
  await org.page.getByLabel("Hallenmiete in Euro").fill("80"); // 8 Spieler: 10,00 €
  await clickReady(org.page.getByRole("button", { name: "Privatspiel anlegen" }));
  await slow(org.page).toHaveURL(/\/lobby\/[0-9a-f-]{36}$/, { timeout: 40_000 });
  const matchId = org.page.url().split("/").pop()!;
  await alsAltspiel(matchId); // Einzelspieler-Szenario: Altspiel (Veranstalter teilt ein)
  await org.page.reload();
  const lobby = new RegExp(`/lobby/${matchId}$`);
  const uebersicht = new RegExp(`/lobby/${matchId}/uebersicht$`);
  const link = await org.page.getByTestId("game-invite").getByRole("textbox").inputValue();

  // drei Mitspieler per Link (Freigabe nötig, abgelehnt, unbeteiligt), vier weitere Plätze aus dem Seed: zusammen 8, also 4 je Team
  const freigabe = await person(browser, "nbfrei");
  const abgelehnt = await person(browser, "nbab");
  const ruhig = await person(browser, "nbruhig");
  for (const p of [freigabe, abgelehnt, ruhig]) {
    await p.page.goto(link);
    await slow(p.page).toHaveURL(lobby, { timeout: 40_000 });
  }
  const gesetzt: string[] = [];
  for (let i = 1; i <= 4; i++) {
    const [u] = await query<{ id: string }>("insert into users (email, name) values ($1, $2) returning id", [`nbseed${i}-${run}@test.local`, `Seed Spieler ${i}`]);
    await query("insert into match_participants (match_id, user_id) values ($1, $2)", [matchId, u.id]);
    gesetzt.push(u.id);
  }
  await slow.poll(async () => (await query("select 1 from match_participants where match_id = $1", [matchId])).length).toBe(8);

  org.page.on("dialog", (d) => void d.accept());
  await org.page.reload();
  await clickReady(org.page.getByRole("button", { name: "Zufällig einteilen" }));
  await slow.poll(async () => (await query("select 1 from match_participants where match_id = $1 and team_id is null", [matchId])).length).toBe(0);
  const echte = [org, freigabe, abgelehnt, ruhig];
  for (const p of echte) await seedCardReady(matchId, await idOf(p.key));
  for (const id of gesetzt) await seedCardReady(matchId, id);
  await query("update match_participants set ready_at = now() where match_id = $1 and user_id = any($2::uuid[])", [matchId, gesetzt]);
  for (const p of echte) {
    await p.page.reload();
    await clickWhenReady(p.page, "Ich bin bereit");
    await slow(p.page.getByRole("button", { name: "Nicht mehr bereit" })).toBeVisible();
  }
  await org.page.reload();
  await clickReady(org.page.getByRole("button", { name: "Ja, mein Team ist komplett: Preis bestätigen und zahlungspflichtig zusagen" }));
  await slow
    .poll(async () => (await query<{ h: Date | null; a: Date | null; f: number | null }>("select home_final_at as h, away_final_at as a, final_share_cents as f from matches where id = $1", [matchId]))[0])
    .toMatchObject({ h: expect.any(Date), a: expect.any(Date), f: 1000 });

  // ohne Fehler: alle landen auf der Übersicht
  await ruhig.page.goto(`/lobby/${matchId}`);
  await slow(ruhig.page).toHaveURL(uebersicht);

  await bankAntwort(matchId, await idOf(freigabe.key), "freigabe");
  await bankAntwort(matchId, await idOf(abgelehnt.key), "abgelehnt");

  // Unbeteiligte weiter zur Übersicht (AC-20: sie erfahren nichts)
  await ruhig.page.goto(`/lobby/${matchId}`);
  await slow(ruhig.page).toHaveURL(uebersicht);
  // Captain/Veranstalter: bleibt in der Lobby und sieht beide Fälle
  await org.page.goto(`/lobby/${matchId}`);
  await expect(org.page).toHaveURL(lobby);
  await expect(org.page.getByTestId("charge-failed-player")).toHaveCount(2);
  // abgelehnte Karte: Fehlerhinweis und Kartenformular, kein Freigabe-Knopf
  await abgelehnt.page.goto(`/lobby/${matchId}`);
  await expect(abgelehnt.page).toHaveURL(lobby);
  await expect(abgelehnt.page.getByTestId("charge-failed")).toBeVisible();
  await expect(abgelehnt.page.getByTestId("charge-failed").getByLabel(/Ich erlaube Soccaz/)).toBeVisible();
  await expect(abgelehnt.page.getByTestId("authorize-section")).toHaveCount(0);
  await expect(abgelehnt.page.getByTestId("to-overview")).toHaveAttribute("href", `/lobby/${matchId}/uebersicht`);
  // Freigabe nötig: Knopf; danach gibt es nichts mehr zu tun, die Lobby leitet wieder um
  await freigabe.page.goto(`/lobby/${matchId}`);
  await expect(freigabe.page).toHaveURL(lobby);
  await clickReady(freigabe.page.getByTestId("authorize-fake"));
  await slow(freigabe.page).toHaveURL(uebersicht);
});
