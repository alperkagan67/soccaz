import { expect, test } from "@playwright/test";
import { clickReady } from "./flows";
import { closeContexts, closeTestDb, devLogin, run } from "./helpers";
import { query, seedOwner, seedUserRole, setPlatformSetting } from "./helpers-db";

// Gescheiterte Turnier-Erstattungen (012, nur Admin 1): Seite /admin/finanzen/turnier/<id>, Hinweis in der Finanzübersicht, Neuversuch und Abschließen mit Pflichtgrund.
// Der Ausgangszustand (abgesagtes Turnier, zwei bezahlte Abbuchungen, zwei gescheiterte Erstattungen) wird in der Datenbank gesetzt; der Neuversuch läuft über den Fake-Anbieter im Server.
test.skip(process.env.PAYMENTS_FAKE !== "1", "braucht PAYMENTS_FAKE=1 (nur Tests)");
test.describe.configure({ mode: "serial" });

test.afterEach(async ({ browser }) => {
  await setPlatformSetting("payments_enabled", false);
  await setPlatformSetting("card_payments_enabled", false);
  await closeContexts(browser);
});
test.afterAll(async () => {
  await closeTestDb();
});

test("Admin 1 versucht eine gescheiterte Turnier-Erstattung neu und schließt eine andere mit Grund ab; Admin 2 hat keinen Zugang", async ({ browser }) => {
  test.setTimeout(300_000);
  await setPlatformSetting("payments_enabled", true);
  await setPlatformSetting("card_payments_enabled", true);
  const orga = await seedUserRole("teorg", "player", "Veranstalter teorg");
  const spieler1 = await seedUserRole("tes1", "player", "Spieler tes1");
  const spieler2 = await seedUserRole("tes2", "player", "Spieler tes2");
  const [t] = await query<{ id: string }>(
    `insert into tournaments (organizer_id, name, city, starts_on, format, max_teams, total_cents, hourly_cents, duration_min, status, registration_deadline, starts_at, is_private, price_round, venue_access_required_snapshot, commission_percent_snapshot, final_share_cents)
     values ($1, $2, 'Essen', (now() + interval '5 days')::date, 'knockout', 2, 16000, 8000, 120, 'cancelled', now() + interval '3 days', now() + interval '5 days', false, 1, false, 10.00, 1000) returning id`,
    [orga, `Erstattungs-Cup ${run}`],
  );
  const zeilen: string[] = [];
  for (const [i, uid] of [spieler1, spieler2].entries()) {
    const [c] = await query<{ id: string }>(
      "insert into payment_charges (tournament_id, user_id, amount_cents, status, payment_intent_id, idempotency_key) values ($1, $2, 1000, 'succeeded', $3, $4) returning id",
      [t.id, uid, `pi_e2e_te${i}_${run}`, `charge:t:${t.id}:${uid}`],
    );
    const [r] = await query<{ id: string }>(
      "insert into payment_refunds (charge_id, tournament_id, user_id, amount_cents, status, idempotency_key, failure_code) values ($1, $2, $3, 1000, 'failed', $4, 'refund_failed') returning id",
      [c.id, t.id, uid, `refund:${c.id}`],
    );
    zeilen.push(r.id);
  }
  const url = `/admin/finanzen/turnier/${t.id}`;

  // Admin 2: kein Zugang
  await seedOwner("teadm");
  await seedUserRole("tezwei", "admin", "Admin tezwei");
  const zwei = await (await browser.newContext()).newPage();
  await devLogin(zwei, `tezwei-${run}@test.local`, "Admin tezwei", "/app");
  await zwei.waitForURL((u) => u.pathname === "/app"); // die Anmeldung ist fertig, bevor die nächste Seite aufgerufen wird (sonst bricht goto die Anmeldung ab)
  await zwei.goto(url);
  await expect(zwei).toHaveURL((u) => u.pathname === "/app"); // Admin 2 wird auf /app geleitet: erst diese Weiterleitung abwarten, sonst bricht das nächste goto sie ab (ERR_ABORTED, CI-Flake)
  await expect(zwei.getByTestId("failed-refunds")).toHaveCount(0);
  await zwei.goto("/admin"); // Aufgabenübersicht: Admin 2 sieht die gescheiterte Turnier-Erstattung nicht
  await expect(zwei.getByRole("heading", { name: /Aufgaben/ })).toBeVisible();
  await expect(zwei.getByTestId("aufgabe-turnier-erstattung")).toHaveCount(0);

  // Admin 1: Hinweis in der Finanzübersicht, Seite mit beiden Fällen
  const adm = await (await browser.newContext()).newPage();
  await devLogin(adm, `teadm-${run}@test.local`, "Admin teadm", "/admin/finanzen");
  await expect(adm.getByTestId("tournament-refunds-open")).toContainText(`Erstattungs-Cup ${run}`);
  await adm.goto("/admin"); // Aufgabenübersicht: Admin 1 sieht das Turnier mit Link auf die Seite
  const aufgabe = adm.getByTestId("aufgabe-turnier-erstattung").filter({ hasText: `Erstattungs-Cup ${run}` });
  await expect(aufgabe).toContainText("2 Erstattungen");
  await expect(aufgabe.getByRole("link")).toHaveAttribute("href", `/admin/finanzen/turnier/${t.id}`);
  await adm.goto("/admin/finanzen/turnier/keine-gueltige-id"); // ungültige ID: Seite nicht gefunden statt Fehler
  await expect(adm.getByRole("heading", { name: "Seite nicht gefunden" })).toBeVisible();
  await adm.goto(url);
  await expect(adm.getByTestId(`failed-refund-${zeilen[0]}`)).toBeVisible();
  await expect(adm.getByTestId(`failed-refund-${zeilen[0]}`).getByTestId("failed-refund-reason")).toContainText("Stripe hat die Erstattung abgelehnt");
  await expect(adm.getByTestId(`failed-refund-${zeilen[1]}`)).toBeVisible();

  await expect(adm.getByTestId(`failed-refund-${zeilen[0]}`)).toContainText("für die Zahlung vom");
  // Neuversuch: der Fake-Anbieter erstattet, die Zeile wird succeeded (neuer Schlüssel)
  await clickReady(adm.getByTestId(`failed-refund-${zeilen[0]}`).getByRole("button", { name: "Erstattung neu versuchen" }));
  // nach dem Neuversuch gilt die Zeile als erledigt: sie verschwindet aus der Liste der offenen Fälle
  await expect(adm.getByTestId(`failed-refund-${zeilen[0]}`)).toHaveCount(0, { timeout: 30_000 });
  await expect(adm.getByTestId(`handled-refund-${zeilen[0]}`)).toContainText(/Neuversuch (erfolgreich|angefordert)/); // sichtbare Rückmeldung (role status)
  await expect
    .poll(async () => (await query<{ s: string; k: string }>("select status as s, idempotency_key as k from payment_refunds where id = $1", [zeilen[0]]))[0], { timeout: 30_000 })
    .toMatchObject({ s: "succeeded" });
  expect((await query<{ k: string }>("select idempotency_key as k from payment_refunds where id = $1", [zeilen[0]]))[0].k).toMatch(/:r1$/);

  // Abschließen: Pflichtgrund
  await adm.reload();
  await expect(adm.getByTestId(`failed-refund-${zeilen[0]}`)).toHaveCount(0);
  const zweite = adm.getByTestId(`failed-refund-${zeilen[1]}`);
  await clickReady(zweite.getByRole("button", { name: /Abschließen/ }));
  const dlg = adm.getByRole("dialog", { name: /abschließen?/ });
  await expect(dlg).toBeVisible();
  await expect(dlg).toContainText("kein Geld bewegt");
  await expect(dlg).toContainText("kein Neuversuch mehr");
  const bestaetigen = dlg.getByRole("button", { name: "Erstattung abschließen" });
  await expect(bestaetigen).toBeDisabled(); // ohne Grund gesperrt
  await dlg.getByLabel("Grund zum Abschließen").fill("außerhalb erstattet");
  await clickReady(bestaetigen);
  await expect.poll(async () => (await query<{ c: string }>("select failure_code as c from payment_refunds where id = $1", [zeilen[1]]))[0].c, { timeout: 30_000 }).toBe("written_off");
  expect((await query<{ c: string }>("select failure_code as c from payment_refunds where id = $1", [zeilen[1]]))[0].c).toBe("written_off");
  await adm.reload();
  await expect(adm.getByTestId("no-failed-refunds")).toBeVisible();
  await expect(adm.getByTestId(`handled-refund-${zeilen[1]}`)).toContainText("kein Geld bewegt");
});
