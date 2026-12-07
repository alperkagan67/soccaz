// Erstnutzer-Test und Abnahme der festen Aktionsleiste in der Lobby (nur lokal, erfundene Daten).
//   npx tsx --env-file=.env.local scripts/seed-aktionsleiste.mts          Zahlungen AN und Karte AN (Kartenmodell)
//   npx tsx --env-file=.env.local scripts/seed-aktionsleiste.mts aus      Zahlungen AUS und Karte AUS
// Schreibt drei Privatspiele (je zwei Teams, in drei Tagen):
//   1 "offen":     leiste-neu ist im Heim-Team, aber noch nicht in der Lobby (Hauptaktion "beitreten"); leiste-karte ist in der Lobby ohne Karte, nicht bereit ("karte", bei AUS "bereit").
//   2 "final":     das Heim-Team ist komplett bereit (bei AN mit Karte), noch nicht bestätigt: leiste-final-captain ("final"); leiste-wartet ist bereit und hat nichts zu tun (keine Leiste).
//   3 "ohne Halle": wie "offen", aber ohne Spielort: leiste-halle-captain.
// Für Terminwahl gibt es seed-zeitwahl.mts, für die Bezahlpause seed-lobby-pause.mts.
// Anmelden über /anmelden mit "Als Dev-Nutzer anmelden". Server für den Test: PAYMENTS_FAKE=1 und TURNIER_ONLY=0 (nur Testlauf, nie Produktion).
// Den Schalter für den neuen Look ändert dieses Skript nicht.
// Jeder Lauf entfernt zuerst die eigenen Seed-Konten (leiste-*@test.local) mit ihren Spielen und legt alles NEU an.
import "./lib/sicherer-ausgang.mjs"; // zuerst: kein roher Datenbankfehler im Protokoll
import { sichereFehlerzeile } from "./lib/sichere-fehlerzeile.mjs";
import { eq } from "drizzle-orm";
import pg from "pg";
import { db } from "../src/db";
import { matches, matchParticipants, teamMembers, users } from "../src/db/schema";
import { acceptPrivateInvite, createPrivateGame } from "../src/server/privategame";
import { vollesSeedTeam } from "./lib/seed-team";
import { setSetting } from "../src/server/settings";
import { cleanupTestData } from "../tests/cleanup";
import { assertSeedAllowed } from "./lib/seed-guard";

// Schutz wie bei den anderen Seed-Skripten: nur localhost:5433 mit soccav2 oder soccaz_w1 bis soccaz_w4, nie NODE_ENV=production, keine Query-Parameter.
try {
  assertSeedAllowed({ nodeEnv: process.env.NODE_ENV, databaseUrl: process.env.DATABASE_URL });
} catch (e) {
  console.error(sichereFehlerzeile(e));
  process.exit(1);
}

const PRAEFIX = "leiste-";

async function konto(kurz: string, name: string) {
  const [neu] = await db
    .insert(users)
    .values({ email: `${PRAEFIX}${kurz}@test.local`, name, city: "Essen", position: "Flexibel", onboardedAt: new Date(), ageConfirmedAt: new Date(), termsAcceptedAt: new Date() })
    .returning({ id: users.id });
  return neu.id;
}

/** Privatspiel zweier Teams; der Gegner-Captain nimmt über den Einladungsweg an. */
async function spiel(kurz: string, captain: string, ort: string, stunden: number) {
  const heim = await vollesSeedTeam(captain, `${PRAEFIX}${kurz}-h`, `Leiste ${kurz} Heim`, 4);
  const { match, token } = await createPrivateGame(captain, {
    teamId: heim,
    city: "Essen",
    venueText: ort,
    startsAt: new Date(Date.now() + stunden * 3_600_000),
    durationMin: 60,
    maxPlayers: 10,
    rentCents: 2000,
  });
  const gegner = await konto(`${kurz}-gegner`, "Gegner Captain");
  const gast = await vollesSeedTeam(gegner, `${PRAEFIX}${kurz}-g`, `Leiste ${kurz} Gast`, 4);
  await acceptPrivateInvite(gegner, token, gast);
  return { id: match.id, heim };
}

const insTeam = (teamId: string, userId: string) => db.insert(teamMembers).values({ teamId, userId, role: "player" }).onConflictDoNothing();

/** Setzt jemanden in die Lobby (Heim-Team), wahlweise schon bereit. */
async function inDieLobby(matchId: string, teamId: string, userId: string, bereit: boolean, karte: boolean) {
  const stand = { teamId, readyAt: bereit ? new Date() : null, cardStatus: karte ? ("card_ready" as const) : ("none" as const) };
  await db.insert(matchParticipants).values({ matchId, userId, ...stand }).onConflictDoUpdate({ target: [matchParticipants.matchId, matchParticipants.userId], set: stand });
}

try {
  const aus = process.argv[2] === "aus";
  const aufraeumen = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
  await cleanupTestData(aufraeumen, PRAEFIX);
  await aufraeumen.end();
  await setSetting(null, "payments_enabled", !aus);
  await setSetting(null, "card_payments_enabled", !aus);

  // 1 offen: beitreten und Karte
  const offenCaptain = await konto("offen-captain", "Offen Captain");
  const offen = await spiel("offen", offenCaptain, "Testhalle Leiste", 72);
  const neu = await konto("neu", "Nina Neu");
  await insTeam(offen.heim, neu);
  const karte = await konto("karte", "Kai Karte");
  await insTeam(offen.heim, karte);
  await inDieLobby(offen.id, offen.heim, karte, false, false);

  // 2 final: Heim-Team komplett bereit, Captain muss nur noch bestätigen
  const finalCaptain = await konto("final-captain", "Fiona Final");
  const fertig = await spiel("final", finalCaptain, "Testhalle Leiste 2", 96);
  const wartet = await konto("wartet", "Wim Wartet");
  await insTeam(fertig.heim, wartet);
  const mitglieder = await db.select({ userId: teamMembers.userId }).from(teamMembers).where(eq(teamMembers.teamId, fertig.heim));
  for (const m of mitglieder) await inDieLobby(fertig.id, fertig.heim, m.userId, true, !aus);

  // 3 ohne Halle: der Captain legt den Spielort erst noch fest
  const halleCaptain = await konto("halle-captain", "Hanna Halle");
  const ohne = await spiel("halle", halleCaptain, "wird entfernt", 120);
  await db.update(matches).set({ venueText: null }).where(eq(matches.id, ohne.id));

  console.log(`Seed Aktionsleiste vorbereitet (Zahlungen ${aus ? "AUS" : "AN"}, Karte ${aus ? "AUS" : "AN"}). Anmelden über /anmelden mit „Als Dev-Nutzer anmelden“.`);
  console.log(`  beitreten:    ${PRAEFIX}neu@test.local            /lobby/${offen.id}`);
  console.log(`  ${aus ? "bereit:      " : "karte:       "} ${PRAEFIX}karte@test.local          /lobby/${offen.id}`);
  console.log(`  final:        ${PRAEFIX}final-captain@test.local  /lobby/${fertig.id}`);
  console.log(`  keine Leiste: ${PRAEFIX}wartet@test.local         /lobby/${fertig.id}`);
  console.log(`  ohne Halle:   ${PRAEFIX}halle-captain@test.local  /lobby/${ohne.id}`);
  console.log("  Server für den Test: PAYMENTS_FAKE=1 und TURNIER_ONLY=0 (nur Testlauf).");
} catch (e) {
  console.error(sichereFehlerzeile(e));
  process.exit(1);
}
process.exit(0);
