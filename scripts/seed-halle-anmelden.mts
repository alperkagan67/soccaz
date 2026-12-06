// Bereitet die lokale Datenbank für den Erstnutzer-Test F1b "Ich habe die Anfrage abgeschickt und verstehe, was jetzt passiert" vor (nur lokal, erfundene Daten).
//   npx tsx --env-file=.env.local scripts/seed-halle-anmelden.mts
// Schreibt zwei Konten (beide @test.local, Anmelden über /anmelden mit "Als Dev-Nutzer anmelden"), beide eingerichtet (Willkommen abgeschlossen), OHNE Halle und ohne Hallenzugang:
//   halleneu-wirt@test.local    : Nutzer ohne Halle -> Ziel F1/F1b: Fußzeile "Halle anmelden" (/halle/anfragen), Formular ausfüllen, "Anfrage senden", die Bestätigung lesen
//   halleneu-zweit@test.local   : zweites Konto ohne Halle (für einen zweiten Lauf, ohne neu zu seeden)
// Das Formular füllt der Tester selbst aus; der Seed legt bewusst keine Anfrage an (Zustand VOR dem Absenden). Keine Schalter, keine Einstellungen.
// Der Server braucht TURNIER_ONLY=0 (im Turnier-Betrieb ist das Hallen-Onboarding gesperrt). Start: / (Fußzeile) oder /halle/anfragen.
// Jeder Lauf entfernt zuerst die eigenen Seed-Konten (halleneu-*@test.local) und die Daten, die an den Konten hängen, und legt die Konten neu an. Eine vom Tester angelegte Halle samt Anfrage bleibt liegen (sie hängt nicht am Konto und wird nicht gelöscht); bei einem zweiten Lauf stehen die alten Einträge noch in der Hallenliste.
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

async function konto(email: string, name: string) {
  const jetzt = new Date();
  await db.insert(users).values({ email, name, city: "Essen", position: "Flexibel", onboardedAt: jetzt, ageConfirmedAt: jetzt, termsAcceptedAt: jetzt });
}

try {
  const aufraeumen = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
  await cleanupTestData(aufraeumen, "halleneu-");
  await aufraeumen.end();
  await konto("halleneu-wirt@test.local", "Halle Neu Wirt");
  await konto("halleneu-zweit@test.local", "Halle Neu Zweit");

  console.log("Seed Halle anmelden vorbereitet (keine Schalter geändert, keine Anfrage angelegt).");
  console.log("  Anmelden über /anmelden mit „Als Dev-Nutzer anmelden“ und einer dieser E-Mail-Adressen:");
  console.log("    halleneu-wirt@test.local    (Nutzer ohne Halle, Willkommen abgeschlossen)");
  console.log("    halleneu-zweit@test.local   (zweites Konto für einen zweiten Lauf)");
  console.log("  Start: / (Fußzeile „Halle anmelden“) oder /halle/anfragen. Server mit TURNIER_ONLY=0.");
} catch (e) {
  console.error(sichereFehlerzeile(e));
  process.exit(1);
}
process.exit(0);
