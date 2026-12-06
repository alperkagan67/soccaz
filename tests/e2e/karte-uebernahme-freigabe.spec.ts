import { expect, test, type Page } from "@playwright/test";
import { clickReady, clickWhenReady, setupLobby } from "./flows";
import { closeContexts, closeTestDb, newUser, run } from "./helpers";
import { query, setPlatformSetting } from "./helpers-db";

// Vertrag 012, AC-7 und Backlog 103: Ein Platz ohne Karte, dessen Anteil ein anderer Spieler übernommen hat, kann sich bereit melden und das Team kann bestätigen.
// Verlangt die Bank danach die Freigabe für den übernommenen Anteil, erreicht der ÜBERNEHMER sie in der Lobby (keine Umleitung zur Übersicht). Der Zustand entsteht über die
// Oberfläche (Bereit, Bestätigung beider Captains); nur die Übernahme und die Antwort der Bank werden in der Datenbank gesetzt. Fake-Pfad wie karte-freigabe.spec.ts.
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

const idOf = async (key: string) => (await query<{ id: string }>("select id from users where email = $1", [`${key}-${run}@test.local`]))[0].id;

async function mate(browser: import("@playwright/test").Browser, key: string, matchId: string, side: "home" | "away", withCard: boolean): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await newUser(page, key);
  const uid = await idOf(key);
  const [m] = await query<{ team: string }>(`select ${side}_team_id as team from matches where id = $1`, [matchId]);
  await query("insert into team_members (team_id, user_id, role) values ($1, $2, 'player') on conflict do nothing", [m.team, uid]);
  await query("insert into match_participants (match_id, user_id, team_id, card_status, ready_at) values ($1, $2, $3, $4, $5)", [matchId, uid, m.team, withCard ? "card_ready" : "none", withCard ? new Date() : null]);
  return page;
}

test("Übernommener Platz ohne Karte wird bereit, das Team bestätigt, der Übernehmer gibt die Zahlung frei", async ({ browser }) => {
  test.setTimeout(600_000);
  const { a: capHome, b: capAway, matchId } = await setupLobby(browser, "uf");
  const lobby = new RegExp(`/lobby/${matchId}$`);
  const uebersicht = new RegExp(`/lobby/${matchId}/uebersicht$`);
  await query("update matches set price_cents = 8000, cost_cents = 8000, venue_text = 'E2E Testhalle' where id = $1", [matchId]);
  await query("update match_participants set card_status = 'card_ready', ready_at = now() where match_id = $1", [matchId]); // beide Captains

  // Heim: Captain + Übernehmer (Karte) + A (ohne Karte) + ein weiterer; Gast: Captain + drei weitere, alle mit Karte und bereit
  const uebernehmer = await mate(browser, "ufy", matchId, "home", true);
  const rot = await mate(browser, "ufx", matchId, "home", false);
  await mate(browser, "ufz", matchId, "home", true);
  for (const k of ["ufg1", "ufg2", "ufg3"]) await mate(browser, k, matchId, "away", true);
  const bId = await idOf("ufy");
  const aId = await idOf("ufx");

  // vor der Übernahme: ohne Karte kein "Bereit" (Knopf gesperrt)
  await rot.goto(`/lobby/${matchId}`);
  await expect(rot.getByRole("button", { name: "Ich bin bereit" })).toBeDisabled();

  // B übernimmt den Anteil von A (Zustand der Übernahme; die Bedienung prüft karte-uebernahme.spec.ts)
  await query("update match_participants set covered_by_user_id = $1, cover_mandate_text = 'cover.mandate.v1.entwurf', cover_accepted_at = now() where match_id = $2 and user_id = $3", [bId, matchId, aId]);

  // A: jetzt bereit möglich, ohne selbst eine Karte
  await rot.reload();
  await expect(rot.getByTestId("card-covered-text")).toBeVisible();
  await clickWhenReady(rot, "Ich bin bereit");
  await slow(rot.getByRole("button", { name: "Nicht mehr bereit" })).toBeVisible();

  // beide Captains bestätigen über die Oberfläche
  for (const cap of [capHome, capAway]) {
    await cap.reload();
    await clickReady(cap.getByRole("button", { name: "Ja, mein Team ist komplett: Preis bestätigen und zahlungspflichtig zusagen" }));
  }
  await slow
    .poll(async () => (await query<{ h: Date | null; a: Date | null }>("select home_final_at as h, away_final_at as a from matches where id = $1", [matchId]))[0])
    .toMatchObject({ h: expect.any(Date), a: expect.any(Date) });

  // die Bank verlangt die Freigabe für den übernommenen Anteil (Zeile gehört A, Zahler ist B)
  await query("insert into payment_profiles (user_id, stripe_customer_id, payment_method_id) values ($1, $2, $3) on conflict (user_id) do nothing", [bId, `cus_e2e_${bId}`, `pm_e2e_${bId}`]);
  await query(
    `insert into payment_charges (match_id, user_id, payer_user_id, amount_cents, status, failure_code, grace_until, idempotency_key, payment_intent_id)
     values ($1, $2, $3, 1000, 'requires_action', 'authentication_required', now() + interval '90 minutes', $4, $5)`,
    [matchId, aId, bId, `charge:${matchId}:${aId}`, `pi_e2e_ue_${bId.slice(0, 8)}`],
  );

  // der Übernommene sieht davon nichts und geht zur Übersicht; der Übernehmer bleibt in der Lobby
  await rot.goto(`/lobby/${matchId}`);
  await slow(rot).toHaveURL(uebersicht);
  expect(await rot.content()).not.toContain("uebernahme-freigabe-section");
  await uebernehmer.goto(`/lobby/${matchId}`);
  await expect(uebernehmer).toHaveURL(lobby);
  await expect(uebernehmer.getByTestId("uebernahme-freigabe-section")).toBeVisible();
  expect(await uebernehmer.getByTestId("uebernahme-freigabe-section").innerText()).not.toContain("Spieler ufx"); // der Block selbst nennt den Übernommenen nicht

  // Freigabe: die Zeile wird bezahlt, danach gibt es nichts mehr zu tun
  await clickReady(uebernehmer.getByTestId("authorize-fake"));
  await slow(uebernehmer).toHaveURL(uebersicht, { timeout: 40_000 });
  expect((await query<{ status: string }>("select status from payment_charges where match_id = $1 and user_id = $2", [matchId, aId]))[0].status).toBe("succeeded");
});
