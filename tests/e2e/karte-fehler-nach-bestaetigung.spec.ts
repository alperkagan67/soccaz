import { expect, test } from "@playwright/test";
import { setupLobby } from "./flows";
import { closeContexts, closeTestDb } from "./helpers";
import { query, setPlatformSetting } from "./helpers-db";

// Vertrag 012, AC-6/7/20: Scheitert die Abbuchung NACH der Bestätigung beider Captains, muss die Lobby mit Fehlerhinweis und Zahlweg erreichbar bleiben
// (die Spielübersicht, auf die sonst umgeleitet wird, hat beides nicht). Fake-Pfad wie karte-freigabe.spec.ts.
test.skip(process.env.PAYMENTS_FAKE !== "1", "braucht PAYMENTS_FAKE=1 (nur Tests)");
test.describe.configure({ mode: "serial" });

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

/** Beide Captains haben bestätigt; die Abbuchung des Spielers mit dem Präfix braucht die Freigabe der Bank (Fenster 90 Minuten). */
async function bestaetigtMitFehler(matchId: string, emailPrefix: string) {
  const [u] = await query<{ id: string }>("select u.id from users u join match_participants p on p.user_id = u.id where p.match_id = $1 and u.email like $2", [matchId, `${emailPrefix}-%`]);
  await query("update matches set home_final_at = now(), away_final_at = now(), final_share_cents = 800 where id = $1", [matchId]);
  await query("insert into payment_profiles (user_id, stripe_customer_id, payment_method_id) values ($1, $2, $3) on conflict (user_id) do nothing", [u.id, `cus_e2e_${u.id}`, `pm_e2e_${u.id}`]);
  await query("update match_participants set card_status = 'failed' where match_id = $1 and user_id = $2", [matchId, u.id]);
  await query(
    `insert into payment_charges (match_id, user_id, amount_cents, status, failure_code, grace_until, idempotency_key, payment_intent_id)
     values ($1, $2, 800, 'requires_action', 'authentication_required', now() + interval '90 minutes', $3, $4)`,
    [matchId, u.id, `charge:${matchId}:${u.id}`, `pi_e2e_nachbest_${u.id.slice(0, 8)}`],
  );
}

test("nach beiden Bestätigungen: der Betroffene bleibt in der Lobby und gibt frei, danach Übersicht; Unbeteiligte gehen direkt zur Übersicht", async ({ browser }) => {
  const { a, b, matchId } = await setupLobby(browser, "nb");
  await bestaetigtMitFehler(matchId, "nba");
  const lobby = new RegExp(`/lobby/${matchId}$`);
  const uebersicht = new RegExp(`/lobby/${matchId}/uebersicht$`);

  // Gegner-Captain: sieht den Fehler nicht und wird wie bisher zur Übersicht geleitet (AC-20)
  await b.goto(`/lobby/${matchId}`);
  await expect(b).toHaveURL(uebersicht);

  // Betroffener: keine Umleitung, Freigabe-Knopf, Link zur Übersicht
  await a.goto(`/lobby/${matchId}`);
  await expect(a).toHaveURL(lobby);
  await expect(a.getByTestId("authorize-section")).toBeVisible();
  await expect(a.getByTestId("to-overview")).toHaveAttribute("href", `/lobby/${matchId}/uebersicht`);

  // nach der Freigabe gibt es nichts mehr zu tun: die Lobby leitet wieder um
  await a.getByTestId("authorize-fake").click();
  await expect(a).toHaveURL(uebersicht, { timeout: 20_000 });
});

test("nach beiden Bestätigungen: bei gescheiterter Freigabe bleiben Hinweis und Lobby erreichbar", async ({ browser }) => {
  const { a, matchId } = await setupLobby(browser, "nc");
  await bestaetigtMitFehler(matchId, "nca");
  await a.goto(`/lobby/${matchId}`);
  await a.getByTestId("authorize-fake-fail").click();
  await expect(a.getByTestId("charge-failed")).toBeVisible({ timeout: 20_000 });
  await expect(a).toHaveURL(new RegExp(`/lobby/${matchId}$`));
});
