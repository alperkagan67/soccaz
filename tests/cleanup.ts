import type { Pool } from "pg";
import { dbUrlAllowed } from "./integration/db-guard";

/** Muster für Konten, die allein aufgeräumt werden: Anfang der E-Mail (nur Kleinbuchstaben, Ziffern, Bindestrich; kein Platzhalter) plus immer @test.local. */
const KONTO_PRAEFIX = /^[a-z0-9][a-z0-9-]{2,40}$/;

/** Eng-Variante einer Anweisung für den Muster-Modus von cleanupTestData: `null` = die Anweisung entfällt (global), sonst die Anweisung ohne die globalen Zusätze. */
export function engVariante(s: string): string | null {
  const t = s.trimStart();
  if (t.startsWith("do $$") || t.startsWith("delete from booking_evidence")) return null; // Beweiskette: nie mitten aus der Kette löschen oder neu nummerieren
  if (t.startsWith("update settings set value") || t.startsWith("delete from sponsors") || t.startsWith("delete from venues where") || t.startsWith("update tournaments set venue_id")) return null;
  return s
    .replace(" or note = 'e2e'", "")
    .replace(" or dispute_id like 'dp_test%'", "")
    .replace(" or lower(invited_email) like '%@test.local' or venue_id in (select id from venues where name like 'E2E %' or manager_user_id in (select id from _tu))", " or venue_id in (select id from venues where manager_user_id in (select id from _tu))");
}

/**
 * Entfernt alle Testdaten: Nutzer mit @test.local samt Teams, Spielen, Buchungen, Zahlungen und Belegen.
 * Das Buchungsjournal ist unveränderlich; das Aufräumen nutzt die Wartungsfreigabe des Triggers, nur in dieser Transaktion.
 * Standard: alles; oder, mit `nurKontenMitPraefix`, nur die Daten der @test.local-Konten, deren E-Mail so beginnt (z. B. "erstattung-", für den Seed).
 * Das Muster trifft nie etwas anderes als @test.local-Konten; ein ungültiges Muster (leer, mit Platzhalter, zu kurz) wirft.
 * Im Muster-Modus laufen nur Anweisungen, die an diese Konten und ihre Teams/Spiele/Turniere gebunden sind: die GLOBALEN Anweisungen (Hallen und Sponsoren anderer Testläufe, Hallenzugänge,
 * Streitfälle dp_test%, Zurücksetzen der Schalter, Neunummerierung der Beweiskette) entfallen (engVariante). Der Aufrufer setzt die Schalter selbst.
 */
export async function cleanupTestData(pool: Pool, nurKontenMitPraefix?: string) {
  if (nurKontenMitPraefix !== undefined && !KONTO_PRAEFIX.test(nurKontenMitPraefix)) throw new Error("cleanupTestData: ungültiges Konto-Muster");
  const muster = nurKontenMitPraefix === undefined ? "%@test.local" : `${nurKontenMitPraefix}%@test.local`;
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query("set local socaz.ledger_maintenance = 'on'");
    await client.query("create temp table _tu on commit drop as select id from users where email like $1", [muster]);
    await client.query("create temp table _tt on commit drop as select id from teams where created_by in (select id from _tu)");
    await client.query(
      "create temp table _tm on commit drop as select id from matches where home_team_id in (select id from _tt) or away_team_id in (select id from _tt)",
    );
    const statements = [
      "update settings set updated_by = null where updated_by in (select id from _tu)",
      "delete from receipts where user_id in (select id from _tu) or match_id in (select id from _tm) or tournament_id in (select id from tournaments where organizer_id in (select id from _tu))",
      "delete from promo_redemptions where user_id in (select id from _tu)",
      "delete from expenses where match_id in (select id from _tm) or created_by in (select id from _tu)",
      "delete from ledger_entries where tournament_id in (select id from tournaments where organizer_id in (select id from _tu))",
      "delete from ledger_entries where debit_user_id in (select id from _tu) or credit_user_id in (select id from _tu) or match_id in (select id from _tm) or actor_id in (select id from _tu)",
      "delete from payments where user_id in (select id from _tu)",
      "delete from promo_codes where created_by in (select id from _tu) or note = 'e2e'",
      "delete from pro_events where pro_team_id in (select id from _tt) or created_by in (select id from _tu)",
      "delete from leagues where created_by in (select id from _tu)",
      "delete from sponsors where name like 'E2E %'",
      "delete from media where owner_id in (select id from _tu)",
      "delete from payment_erasure_tasks where user_id in (select id from _tu)",
      "delete from payment_dispute_entries where dispute_row_id in (select id from payment_disputes where match_id in (select id from _tm) or payer_user_id in (select id from _tu) or dispute_id like 'dp_test%')",
      // M5 (Turnier auf Karte): Zahlungszeilen eines Turniers (Fremdschluessel ohne cascade) vor dem Loeschen des Turniers entfernen
      "delete from payment_dispute_entries where dispute_row_id in (select id from payment_disputes where tournament_id in (select id from tournaments where organizer_id in (select id from _tu)))",
      "delete from payment_disputes where tournament_id in (select id from tournaments where organizer_id in (select id from _tu))",
      "delete from payment_refunds where tournament_id in (select id from tournaments where organizer_id in (select id from _tu))",
      "delete from payment_charges where tournament_id in (select id from tournaments where organizer_id in (select id from _tu))",
      "delete from payment_setup_intents where tournament_id in (select id from tournaments where organizer_id in (select id from _tu))",
      "delete from payment_disputes where match_id in (select id from _tm) or payer_user_id in (select id from _tu) or dispute_id like 'dp_test%'",
      // Beweisprotokoll (009 M3): ohne Fremdschluessel (Plan 14.1), aber der Guard auf matches/venues verweigert das Loeschen von Spielen mit Eintraegen: Eintraege der Testspiele VOR den Spielen
      // entfernen (die Wartungsausnahme gilt in dieser Transaktion; dann schreiben die Trigger auf den Fachtabellen nichts). Nur Testspiele; Eintraege fremder Spiele und Seed-Protokolle bleiben.
      // Das Loeschen mitten aus der globalen Kette erzeugt eine seq-Luecke und bricht prev_hash: darum wird die Kette danach NEU NUMMERIERT und neu verkettet (nur in dieser Test-/Entwicklungs-
      // Datenbank, nie produktiv und nie die Haupt-DB (Schutz: NODE_ENV, dbUrlAllowed, current_database()); verifyEvidenceChain bleibt in den Folgetests gueltig).
      // Nebenwirkung in Entwicklungs-Datenbanken: der Tagesjob evidence-head meldet danach einmal "frueherer Kopf-Hash nicht mehr in der Kette" (erwartet, nur Testdaten).
      "delete from booking_evidence where match_id in (select id from _tm) or tournament_id in (select id from tournaments where organizer_id in (select id from _tu))",
      `do $$
       declare r booking_evidence%rowtype; prev text := ''; i integer := 0; h text;
       begin
         if current_database() = 'soccav2' then return; end if; -- Haupt-Entwicklungsdatenbank: nie neu verketten
         for r in select * from booking_evidence order by seq loop
           i := i + 1;
           update booking_evidence set seq = i, prev_hash = prev where id = r.id returning * into r;  -- aufsteigend: neue seq <= alte seq, kein Konflikt mit dem Unique-Index
           h := evidence_hash_of(r); -- Version 1 oder 2 (Plan 16f.6)
           update booking_evidence set hash = h where id = r.id;
           prev := h;
         end loop;
         update booking_evidence_counter set last_seq = i, last_hash = prev where id = 1;
       end $$`,
      "delete from matches where id in (select id from _tm)",
      // 011 M1: Betreiber-Zugänge zuerst (Fremdschlüssel auf Nutzer ohne cascade, auf Halle restrict)
      "delete from venue_access where user_id in (select id from _tu) or assigned_by in (select id from _tu) or lower(invited_email) like '%@test.local' or venue_id in (select id from venues where name like 'E2E %' or manager_user_id in (select id from _tu))",
      // M5-1: Turniere verweisen auf ihre Partnerhalle (Fremdschluessel ohne cascade): vor dem Loeschen der Test-Hallen den Verweis loesen
      "update tournaments set venue_id = null where organizer_id in (select id from _tu) and venue_id in (select id from venues where name like 'E2E %' or osm_id like 'seed-venue-%')",
      "delete from venues where name like 'E2E %'",
      "delete from tournaments where organizer_id in (select id from _tu)",
      // venues.manager_user_id hat keinen Fremdschlüssel: ohne Zurücksetzen bliebe nach dem Löschen der Testnutzer ein Betreiber ohne Nutzer stehen
      // (Hallen-Anfragen liefen dann in Leere oder scheiterten an der Benachrichtigung). Die Seed-Hallen (seed-venue-*, aus dem Frontend-Seed) sind Testdaten.
      "update venues set manager_user_id = null where manager_user_id in (select id from _tu)",
      "delete from venues where osm_id like 'seed-venue-%'",
      "delete from audit_log where actor_id in (select id from _tu)",
      "delete from teams where id in (select id from _tt)",
      "delete from users where id in (select id from _tu)",
      "update settings set value = 'false'::jsonb where key = 'payments_enabled'",
      "update settings set value = 'false'::jsonb where key = 'card_payments_enabled'", // Leck-Fix (Schalter-Flip): auch der Kartenschalter geht nach jeder Datei zurueck auf den Produktionsstandard
      "update settings set value = '8'::jsonb where key = 'min_paid_players'",
    ];
    // Neuverkettung der Beweiskette nur gegen eine erlaubte lokale Datenbank und nie produktiv (Review R-T224)
    const rebuildAllowed = process.env.NODE_ENV !== "production" && dbUrlAllowed(process.env.DATABASE_URL);
    for (const roh of statements) {
      const s = nurKontenMitPraefix === undefined ? roh : engVariante(roh);
      if (s === null) continue;
      if (s.trimStart().startsWith("do $$") && !rebuildAllowed) continue;
      await client.query(s);
    }
    await client.query("commit");
  } catch (error) {
    await client.query("rollback").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
