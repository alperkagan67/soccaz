// Bereitet die lokale Datenbank für den Erstnutzer-Test "Ich möchte ein Turnier anlegen" vor (nur lokal, erfundene Daten).
//   npx tsx --env-file=.env.local scripts/seed-veranstalter.mts
// Schreibt drei Konten (alle @test.local, Anmelden über /anmelden mit "Als Dev-Nutzer anmelden"):
//   veranstalter-eingerichtet@test.local : freigeschalteter Veranstalter (is_organizer), Willkommen abgeschlossen  -> Ziel: höchstens 3 Aktionen bis zum Assistenten
//   veranstalter-frisch@test.local       : freigeschalteter Veranstalter, Willkommen NOCH NICHT abgeschlossen      -> Ziel: höchstens 12 Aktionen ab der Startseite
//   veranstalter-spieler@test.local      : normaler Spieler, nicht freigeschaltet                                  -> Ziel: "Ich möchte wissen, wie ich Veranstalter werde"
// Der Server braucht TURNIER_ONLY=0 nur, wenn auch Lobby-Wege getestet werden; die Turnierliste und der Assistent sind in beiden Betriebsarten offen. Es werden keine Schalter geändert.
// Jeder Lauf entfernt zuerst die eigenen Seed-Konten (veranstalter-*@test.local) mit ihren Daten und legt die Konten neu an.
import "./lib/sicherer-ausgang.mjs"; // zuerst: kein roher Datenbankfehler im Protokoll
import { sichereFehlerzeile } from "./lib/sichere-fehlerzeile.mjs";
import pg from "pg";
import { db } from "../src/db";
import { users } from "../src/db/schema";
import { cleanupTestData } from "../tests/cleanup";
import { assertSeedAllowed } from "./lib/seed-guard";

// Schutz wie bei den anderen Seed-Skripten: nur localhost:5433 mit soccav2 oder soccaz_w1 bis soccaz_w4, nie NODE_ENV=production, keine Query-Parameter.
try {
  assertSeedAllowed({ nodeEnv: process.env.NODE_ENV, databaseUrl: process.env.DATABASE_URL });
} catch (e) {
  console.error(sichereFehlerzeile(e));
  process.exit(1);
}

type Optionen = { organizer: boolean; eingerichtet: boolean };

async function konto(email: string, name: string, o: Optionen) {
  const jetzt = new Date();
  await db.insert(users).values({
    email,
    name,
    city: "Essen",
    position: "Flexibel",
    isOrganizer: o.organizer,
    onboardedAt: o.eingerichtet ? jetzt : null,
    ageConfirmedAt: o.eingerichtet ? jetzt : null,
    termsAcceptedAt: o.eingerichtet ? jetzt : null,
  });
}

try {
  const aufraeumen = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
  await cleanupTestData(aufraeumen, "veranstalter-");
  await aufraeumen.end();
  await konto("veranstalter-eingerichtet@test.local", "Veranstalter Eingerichtet", { organizer: true, eingerichtet: true });
  await konto("veranstalter-frisch@test.local", "Veranstalter Frisch", { organizer: true, eingerichtet: false });
  await konto("veranstalter-spieler@test.local", "Veranstalter Spieler", { organizer: false, eingerichtet: true });

  console.log("Seed Veranstalter vorbereitet (keine Schalter geändert).");
  console.log("  Anmelden über /anmelden mit „Als Dev-Nutzer anmelden“ und einer dieser E-Mail-Adressen:");
  console.log("    veranstalter-eingerichtet@test.local  (freigeschaltet, eingerichtet)");
  console.log("    veranstalter-frisch@test.local        (freigeschaltet, Willkommen noch offen)");
  console.log("    veranstalter-spieler@test.local       (nicht freigeschaltet)");
  console.log("  Start: / oder /turniere.");
} catch (e) {
  console.error(sichereFehlerzeile(e));
  process.exit(1);
}
process.exit(0);
