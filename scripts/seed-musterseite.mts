// Bereitet die lokale Datenbank für den Erstnutzer-Test der Seite „Turnier anlegen“ (Assistent) vor (nur lokal, erfundene Daten).
//   npx tsx --env-file=.env.local scripts/seed-musterseite.mts
// Schreibt: 5 erfundene Partnerhallen (Bottrop 2, Essen 2, Bochum 1; aktiv, freigegeben, 2 Plätze) mit Preisen für 60 und 90 Minuten, den Schalter turnier_assistent_enabled=an,
// payments_enabled=an (BEGRÜNDUNG: Preise der Hallen und Hallenkosten sind nur bei eingeschalteten Zahlungen sichtbar, der Test prüft sie; die Kartenzahlung bleibt AUS, es fließt kein Geld)
// und das Konto erstnutzer@test.local als Veranstalter, noch ohne Willkommen. Bielefeld und Köln bleiben ohne Halle. Wiederholbar: bestehende Einträge werden angeglichen.
import "./lib/sicherer-ausgang.mjs"; // zuerst: kein roher Datenbankfehler im Protokoll
import { sichereFehlerzeile } from "./lib/sichere-fehlerzeile.mjs";
import { eq } from "drizzle-orm";
import { db } from "../src/db";
import { users } from "../src/db/schema";
import { priceRules, venues } from "../src/db/schema-finance";
import { setSetting } from "../src/server/settings";
import { assertSeedAllowed } from "./lib/seed-guard";

// Schutz wie bei den anderen Seed-Skripten (Backlog 56): nur localhost:5433 mit soccav2 oder soccaz_w1 bis soccaz_w4, keine Query-Parameter.
try {
  assertSeedAllowed({ nodeEnv: process.env.NODE_ENV, databaseUrl: process.env.DATABASE_URL });
} catch (e) {
  console.error(sichereFehlerzeile(e));
  process.exit(1);
}

const KONTO = "erstnutzer@test.local";
// Stadt, Name, Adresse, Preis 60 Minuten, Preis 90 Minuten (Cent)
const HALLEN: [string, string, string, number, number][] = [
  ["Bottrop", "Sporthalle Bottrop-Mitte", "Kirchplatz 4", 7500, 10500],
  ["Bottrop", "Soccer Arena Bottrop", "Industriestr. 12", 9000, 12500],
  ["Essen", "Kickpoint Essen", "Rüttenscheider Str. 80", 8500, 12000],
  ["Essen", "Halle am Stadtgarten", "Gartenweg 2", 7000, 9800],
  ["Bochum", "Sportpark Bochum Süd", "Hauptstr. 55", 8000, 11000],
];

for (const [city, name, address, p60, p90] of HALLEN) {
  const [vorhanden] = await db.select({ id: venues.id }).from(venues).where(eq(venues.name, name));
  const werte = { city, address, isPartner: true, active: true, approvalStatus: "approved" as const, courtCount: 2 };
  let id = vorhanden?.id;
  if (id) await db.update(venues).set(werte).where(eq(venues.id, id));
  else id = (await db.insert(venues).values({ name, ...werte }).returning({ id: venues.id }))[0].id;
  await db.delete(priceRules).where(eq(priceRules.venueId, id)); // nur die Regeln dieser erfundenen Halle
  for (const [durationMin, priceCents] of [[60, p60], [90, p90]] as const) await db.insert(priceRules).values({ venueId: id, durationMin, priceCents, costCents: priceCents, validFrom: "2020-01-01" });
}

await setSetting(null, "turnier_assistent_enabled", true);
await setSetting(null, "payments_enabled", true);
await setSetting(null, "card_payments_enabled", false);

const [konto] = await db.select({ id: users.id }).from(users).where(eq(users.email, KONTO));
if (konto) await db.update(users).set({ isOrganizer: true, onboardedAt: null }).where(eq(users.id, konto.id));
else await db.insert(users).values({ email: KONTO, name: "Erstnutzer", isOrganizer: true });

console.log(`Musterseite vorbereitet: ${HALLEN.length} Hallen, Schalter an, Konto ${KONTO} (Veranstalter, ohne Willkommen). Anmelden über /anmelden mit „Als Dev-Nutzer anmelden“.`);
process.exit(0);
