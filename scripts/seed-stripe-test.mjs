// Testdaten für den Stripe-Testmodus-Lauf (docs/design/stripe-testlauf.md), nur lokal: zehn Testspieler und zwei Privatspiele mit Miete, fertig eingeteilt.
// Karten hinterlegt jeder Spieler selbst im Browser (Stripe Elements, Testkarte): dieses Skript spricht NICHT mit Stripe und liest keinen Schlüssel.
// Aufruf: node --env-file=.env.local scripts/seed-stripe-test.mjs   (jeder Lauf legt zwei NEUE Spiele an, die Spieler bleiben dieselben; es wird nichts gelöscht)
// Aufräum-Rest (bekannt): Jedes Spiel bekommt ein Team mit drei Mitgliedern @test.local (Präfix stripemitglied, siehe scripts/lib/seed-team.ts), die bei jedem Lauf neu entstehen und
// NICHT automatisch gelöscht werden. Wegräumen: cleanupTestData(pool, "stripemitglied") aus tests/cleanup.ts (entfernt nur diese Mitglieder-Konten; die Teams des Veranstalters bleiben).
// Braucht zur Laufzeit `tsx` (devDependency): nach `npm ci`, nicht mit `npm ci --omit=dev`.
import "./lib/sicherer-ausgang.mjs"; // zuerst: kein roher Datenbankfehler im Protokoll
import { sichereFehlerzeile } from "./lib/sichere-fehlerzeile.mjs";
import pg from "pg";
import { tsImport } from "tsx/esm/api";

// Schutz wie bei den anderen Seed-Skripten (scripts/lib/seed-guard.ts): nur localhost:5433 mit soccav2 oder soccaz_w1 bis soccaz_w4, nie NODE_ENV=production, keine Query-Parameter.
const { assertSeedAllowed } = await tsImport("./lib/seed-guard.ts", import.meta.url);
let ziel;
try {
  ziel = assertSeedAllowed({ nodeEnv: process.env.NODE_ENV, databaseUrl: process.env.DATABASE_URL });
} catch (e) {
  console.error(sichereFehlerzeile(e));
  process.exit(1);
}

const { enableCardModel } = await tsImport("./lib/seed-switches.ts", import.meta.url);
const { createPrivateGame } = await tsImport("../src/server/privategame.ts", import.meta.url);
const { vollesSeedTeam } = await tsImport("./lib/seed-team.ts", import.meta.url);
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2 });

const MIETE_CENT = 2000; // 20 Euro, bei acht Spielern 2,50 Euro je Karte
const PLAETZE = 8; // vier je Team: darunter lässt sich ein Spiel nicht bestätigen (MIN_READY_PER_TEAM)
// Anstoß unter 48 Stunden: abgebucht wird sofort nach der Bestätigung, niemand wartet auf eine Frist
const SZENARIEN = [
  { name: "A Abbuchung, Erstattung, Zahlungsstreit", stunden: 30, warteliste: 0 },
  { name: "B Fehlschlag, Nachzahlfenster, Nachrücker", stunden: 100 / 60, warteliste: 2 }, // Nachzahlfenster endet eine Stunde vor Anstoß: etwa 40 Minuten
];

async function spieler(nr) {
  const email = `stripe-${nr}@soccav2.local`;
  const r = await pool.query(
    `insert into users (email, name, city, position, onboarded_at, age_confirmed_at, terms_accepted_at)
     values ($1, $2, 'Essen', 'Flexibel', now(), now(), now())
     on conflict (email) do update set name = excluded.name returning id`,
    [email, `Stripe Test ${nr}`],
  );
  return { id: r.rows[0].id, email };
}

try {
  const alle = [];
  for (let nr = 1; nr <= PLAETZE + 2; nr++) alle.push(await spieler(nr));
  const veranstalter = alle[0];

  const geschaltet = await enableCardModel(pool); // wie die anderen Dev-Seeds: nur diese lokale Datenbank
  const spiele = [];
  for (const s of SZENARIEN) {
    // Neue Privatspiele laufen zwischen zwei Teams. Dieses Szenario braucht Einzelspieler mit Einteilung (Warteliste): darum wird das Spiel zum Altspiel gemacht
    // (Heim-Team = Wegwerf-Team, der Veranstalter ist Captain beider Teams, wie vor der Team-Pflicht).
    const teamId = await vollesSeedTeam(veranstalter.id, "stripe", "Stripe Seed", 4);
    const { match } = await createPrivateGame(veranstalter.id, {
      teamId,
      city: "Essen",
      venueText: "Testhalle Stripe",
      startsAt: new Date(Date.now() + s.stunden * 3_600_000),
      durationMin: 60,
      maxPlayers: PLAETZE,
      rentCents: MIETE_CENT,
    });
    await pool.query("delete from team_members where team_id = $1 and role <> 'admin'", [match.homeTeamId]);
    await pool.query("update teams set kind = 'private', name = 'Team Rot', slug = $2 where id = $1", [match.homeTeamId, `seed-rot-${match.id.slice(0, 8)}`]);
    await pool.query("update teams set name = 'Team Blau' where id = $1", [match.awayTeamId]);
    await pool.query("insert into team_members (team_id, user_id, role) values ($1, $2, 'admin') on conflict do nothing", [match.awayTeamId, veranstalter.id]);
    // Einteilung: die ersten vier ins Heimteam, die nächsten vier ins Auswärtsteam, der Rest wartet ohne Team (Warteliste für den Nachrücker)
    for (let i = 0; i < PLAETZE + s.warteliste; i++) {
      const team = i < PLAETZE / 2 ? match.homeTeamId : i < PLAETZE ? match.awayTeamId : null;
      await pool.query(
        "insert into match_participants (match_id, user_id, team_id) values ($1, $2, $3) on conflict (match_id, user_id) do update set team_id = excluded.team_id",
        [match.id, alle[i].id, team],
      );
    }
    spiele.push({ ...s, id: match.id });
  }

  console.log(`Testdaten angelegt in ${ziel.host}:${ziel.port}/${ziel.database}.`);
  if (geschaltet.length) console.log(`Schalter eingeschaltet (nur diese lokale Datenbank): ${geschaltet.join(", ")}.`);
  console.log(`Anmeldung im Browser über den Dev-Login: ${veranstalter.email} (Veranstalter) bis ${alle.at(-1).email}.`);
  for (const s of spiele) console.log(`Spiel ${s.name}: /lobby/${s.id}${s.warteliste ? ` (Warteliste: ${alle.slice(PLAETZE, PLAETZE + s.warteliste).map((a) => a.email).join(", ")})` : ""}`);
  console.log("Weiter mit docs/design/stripe-testlauf.md. Nur Testschlüssel (sk_test_, pk_test_) und Testkarten verwenden.");
} catch (e) {
  console.error("Abbruch:", sichereFehlerzeile(e));
  process.exitCode = 1;
} finally {
  await pool.end();
}
process.exit();
