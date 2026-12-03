// Bereitet die lokale Datenbank für den Erstnutzer-Test "Spiel absagen und erstatten" und "gescheiterte Turnier-Erstattung" vor (nur lokal, erfundene Daten).
//   npx tsx --env-file=.env.local scripts/seed-admin-erstattung.mts
// Schreibt: das Konto admin1@test.local als Admin 1 (Owner); ein Privatspiel mit ZWEI bezahlten Anteilen (je 10,00 €, Abbuchung als erfolgreich gesetzt, mit Hauptbuchzeile);
// zwei abgesagte Turniere mit je einer bezahlten Abbuchung und einer GESCHEITERTEN Erstattung: eine mit Code refund_failed (Neuversuch möglich), eine mit charge_disputed (Zahlungsstreit);
// die Schalter payments_enabled und card_payments_enabled an (die Erstattung läuft über den Zahlungsanbieter des Servers).
// WICHTIG: Die Zahlungen sind erfundene Fake-Abbuchungen. Erstatten lässt sich nur mit dem Fake-Anbieter (Server mit PAYMENTS_FAKE=1 starten, nur im Testlauf, nie in Produktion).
// Der Server startet mit TURNIER_ONLY=0 (sonst ist das Lobby-Spiel gesperrt); die Startsperre selbst wird hier nicht verändert. Es werden keine Schlüssel gelesen oder ausgegeben.
// Jeder Lauf entfernt zuerst die eigenen Seed-Konten (erstattung-*@test.local) mit ihren Spielen und legt ein NEUES Spiel „Seed Rot gegen Seed Blau“ und zwei NEUE Turniere an; admin1@test.local bleibt.
import "./lib/sicherer-ausgang.mjs"; // zuerst: kein roher Datenbankfehler im Protokoll
import { sichereFehlerzeile } from "./lib/sichere-fehlerzeile.mjs";
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { db } from "../src/db";
import { matchParticipants, matches, paymentCharges, paymentDisputes, paymentRefunds, users } from "../src/db/schema";
import { ledgerEntries } from "../src/db/schema-finance";
import { createPrivateGame } from "../src/server/privategame";
import { vollesSeedTeam } from "./lib/seed-team";
import { setSetting } from "../src/server/settings";
import pg from "pg";
import { cleanupTestData } from "../tests/cleanup";
import { teams } from "../src/db/schema";
import { assertSeedAllowed } from "./lib/seed-guard";

// Schutz wie bei den anderen Seed-Skripten: nur localhost:5433 mit soccav2 oder soccaz_w1 bis soccaz_w4, nie NODE_ENV=production, keine Query-Parameter.
try {
  assertSeedAllowed({ nodeEnv: process.env.NODE_ENV, databaseUrl: process.env.DATABASE_URL });
} catch (e) {
  console.error(sichereFehlerzeile(e));
  process.exit(1);
}

const ADMIN = "admin1@test.local";
const SPIELER = "erstattung-spieler@test.local";
const ANTEIL = 1000; // 10,00 € je Platz

async function konto(email: string, name: string) {
  const [vorhanden] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  if (vorhanden) return vorhanden.id;
  const [neu] = await db
    .insert(users)
    .values({ email, name, city: "Essen", position: "Flexibel", onboardedAt: new Date(), ageConfirmedAt: new Date(), termsAcceptedAt: new Date() })
    .returning({ id: users.id });
  return neu.id;
}

try {
  // Admin 1: es gibt höchstens einen je Datenbank. Gibt es schon einen anderen, bricht das Skript ab, ohne etwas zu ändern.
  const owner = await db.select({ email: users.email }).from(users).where(eq(users.isOwner, true));
  if (owner.length > 0 && owner[0].email !== ADMIN) {
    console.error("In dieser Datenbank gibt es schon einen anderen Admin 1. Bitte eine eigene Datenbank (soccaz_w1 bis soccaz_w4) ohne Admin 1 verwenden. Es wurde nichts geändert.");
    process.exit(1);
  }
  // Wiederholbar: vorher nur die EIGENEN Seed-Konten (E-Mail beginnt mit erstattung-, immer @test.local) samt ihren Spielen, Mannschaften und Turnieren entfernen; admin1@test.local bleibt
  const aufraeumen = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
  await cleanupTestData(aufraeumen, "erstattung-");
  await aufraeumen.end();
  const adminId = await konto(ADMIN, "Admin 1");
  await db.update(users).set({ role: "admin", isOwner: true }).where(eq(users.id, adminId));
  const spielerId = await konto(SPIELER, "Erstattung Spieler");

  await setSetting(null, "payments_enabled", true);
  await setSetting(null, "card_payments_enabled", true);

  // --- Spiel mit zwei bezahlten Anteilen (Privatspiel, 20 € Miete, zwei Plätze mit abgebuchtem Anteil) ---
  const { match } = await createPrivateGame(spielerId, {
    teamId: await vollesSeedTeam(spielerId, "erstattung-", "Seed Rot"),
    city: "Essen",
    venueText: "Testhalle Erstattung",
    startsAt: new Date(Date.now() + 72 * 3_600_000),
    durationMin: 60,
    maxPlayers: 10,
    rentCents: 2 * ANTEIL,
  });
  await db.update(teams).set({ name: "Seed Rot" }).where(eq(teams.id, match.homeTeamId));
  await db.update(teams).set({ name: "Seed Blau" }).where(eq(teams.id, match.awayTeamId));
  const [vorhandenerPlatz] = await db.select({ userId: matchParticipants.userId }).from(matchParticipants).where(eq(matchParticipants.matchId, match.id));
  const platz1 = vorhandenerPlatz?.userId ?? spielerId;
  const zweiter = await konto("erstattung-spieler2@test.local", "Erstattung Spieler 2");
  await db.insert(matchParticipants).values({ matchId: match.id, userId: zweiter, teamId: match.homeTeamId }).onConflictDoNothing();
  for (const uid of [platz1, zweiter]) {
    await db.update(matchParticipants).set({ cardStatus: "charged", readyAt: new Date() }).where(sql`${matchParticipants.matchId} = ${match.id} and ${matchParticipants.userId} = ${uid}`);
    await db.insert(paymentCharges).values({ matchId: match.id, userId: uid, amountCents: ANTEIL, status: "succeeded", paymentIntentId: `pi_seed_${randomUUID()}`, idempotencyKey: `charge:${match.id}:${uid}` });
    await db.insert(ledgerEntries).values({ debitAccount: "clearing", creditAccount: "revenue", amountCents: ANTEIL, kind: "match_share", matchId: match.id, idempotencyKey: `seed-erstattung:${randomUUID()}`, reason: "Seed Abbuchung Anteil (Karte)" });
  }
  await db.update(matches).set({ status: "confirmed", finalShareCents: ANTEIL, homeFinalAt: new Date(), awayFinalAt: new Date(), settledAt: new Date() }).where(eq(matches.id, match.id));

  // --- Turniere mit gescheiterter Erstattung (abgesagt, eine bezahlte Abbuchung je Turnier) ---
  const turniere: { id: string; name: string; code: string }[] = [];
  for (const [name, code] of [["Erstattungs-Cup Neuversuch", "refund_failed"], ["Erstattungs-Cup Streit", "charge_disputed"]] as const) {
    const t = await db.execute(sql`
      insert into tournaments (organizer_id, name, city, starts_on, format, max_teams, total_cents, hourly_cents, duration_min, status, registration_deadline, starts_at, is_private, price_round, venue_access_required_snapshot, commission_percent_snapshot, final_share_cents)
      values (${spielerId}, ${`${name} ${Date.now().toString(36)}`}, 'Essen', (now() + interval '5 days')::date, 'knockout', 2, 16000, 8000, 120, 'cancelled', now() + interval '3 days', now() + interval '5 days', false, 1, false, 10.00, ${ANTEIL}) returning id, name`);
    const row = t.rows[0] as { id: string; name: string };
    const pi = `pi_seed_${randomUUID()}`;
    const [abbuchung] = await db.insert(paymentCharges).values({ tournamentId: row.id, userId: zweiter, amountCents: ANTEIL, status: "succeeded", paymentIntentId: pi, idempotencyKey: `charge:t:${row.id}:${zweiter}` }).returning({ id: paymentCharges.id });
    await db.insert(ledgerEntries).values({ debitAccount: "clearing", creditAccount: "venue_payable", amountCents: ANTEIL, kind: "tournament_entry", tournamentId: row.id, idempotencyKey: `charge:${pi}`, reason: "Seed Abbuchung Startgeld (Karte)" });
    await db.insert(paymentRefunds).values({ chargeId: abbuchung.id, tournamentId: row.id, userId: zweiter, amountCents: ANTEIL, status: "failed", idempotencyKey: `refund:${abbuchung.id}`, failureCode: code });
    // Zahlungsstreit zur Abbuchung: ohne Datensatz zeigt die Seite Zahlungsstreit sonst "Noch kein Zahlungsstreit" (nur Testdaten, Status needs_response, Beweisfrist in 7 Tagen)
    if (code === "charge_disputed") await db.insert(paymentDisputes).values({ disputeId: `dp_seed_${randomUUID()}`, chargeId: abbuchung.id, paymentIntentId: pi, tournamentId: row.id, payerUserId: zweiter, amountCents: ANTEIL, currency: "eur", reason: "fraudulent", status: "needs_response", evidenceDueBy: new Date(Date.now() + 7 * 86_400_000), lastEventAt: new Date() });
    turniere.push({ id: row.id, name: row.name, code });
  }

  console.log("Seed Erstattung vorbereitet. Anmelden über /anmelden mit „Als Dev-Nutzer anmelden“ als admin1@test.local (Admin 1).");
  console.log(`  Spiel mit zwei bezahlten Anteilen: /admin/finanzen/spiel/${match.id}`);
  for (const t of turniere) console.log(`  Turnier „${t.name}“ (gescheiterte Erstattung, Code ${t.code}): /admin/finanzen/turnier/${t.id}`);
  console.log("  Server für den Test: PAYMENTS_FAKE=1 und TURNIER_ONLY=0 (nur Testlauf).");
} catch (e) {
  console.error(sichereFehlerzeile(e));
  process.exit(1);
}
process.exit(0);
