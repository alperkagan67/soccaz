import { and, eq, gt, inArray, or, sql } from "drizzle-orm";
import { hallenAnfragenDesKontos, lockVenues, revokeAccessOfUser } from "./venue-access";
import { db } from "@/db";
import { matchParticipants, matchRequests, matches, notifications, paymentCharges, paymentDisputes, paymentErasureTasks, paymentProfiles, paymentRefunds, paymentSetupIntents, teamMembers, teams, users } from "@/db/schema";
import { evidenceActor, ledgerEntries, payments, receipts } from "@/db/schema-finance";
import { tournamentMatches, tournamentPlayers, tournaments } from "@/db/schema-league";
import { lockGamesNoWait } from "./tournaments";
import { comments, media, venueReviews } from "@/db/schema-content";
import { mvpVotes, playerStats, userBadges, userReliability } from "@/db/schema-community";
import { matchmakingQueue } from "@/db/schema-matchmaking";
import { CITIES } from "@/lib/validation";
import { ACCENTS, FEET } from "@/lib/profile-options";
import { RANG_ALTER_FEHLER, entscheideGastProfil, gastWahlAus } from "@/lib/profil-gast";
import { audit } from "./audit";
import { walletBalance } from "./ledger";
import { DomainError } from "./teams";
import { hasChargeRows } from "./wallet";
import { isDisputeOpen } from "./payments/dispute-parse";

const POSITIONS = ["Torwart", "Abwehr", "Mittelfeld", "Angriff", "Flexibel"];

export function cleanBio(value: string | undefined | null): string | null {
  const text = (value ?? "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").replace(/\r\n?/g, "\n").trim();
  if (text.length > 280) throw new DomainError("Der Steckbrief darf höchstens 280 Zeichen lang sein.");
  return text || null;
}

const cleanLine = (v: string | undefined, max: number, label: string) => {
  const t = (v ?? "").replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim();
  if (t.length > max) throw new DomainError(`${label}: höchstens ${max} Zeichen.`);
  return t || null;
};

export type ProfileInput = { name: string; city: string; position: string; profilePublic: boolean; /** "In Ranglisten anzeigen" (undefined = keine Änderung); beim Wieder-Einschalten Pflicht: Selbstauskunft ueber18 (nicht gespeichert). */ rankingsVisible?: boolean; /** Wahl "Profil für Gäste sichtbar": "ja", "nein" oder leer (keine Änderung, bei Bestandskonten weiter ohne Wahl). */ gastProfil?: string; /** Selbstauskunft "ich bin mindestens 18" (Kästchen, wird NICHT gespeichert); Pflicht beim Einschalten der Gäste-Sichtbarkeit. */ ueber18?: boolean; bio?: string; nickname?: string; accentColor?: string; shirtNumber?: string | number | null; favoriteClub?: string; strongFoot?: string };

export async function updateProfile(userId: string, input: ProfileInput) {
  const bio = cleanBio(input.bio);
  const nickname = cleanLine(input.nickname, 24, "Spitzname");
  const favoriteClub = cleanLine(input.favoriteClub, 40, "Lieblingsverein");
  const accentColor = input.accentColor && input.accentColor in ACCENTS ? input.accentColor : null;
  const strongFoot = input.strongFoot && (FEET as readonly string[]).includes(input.strongFoot) ? input.strongFoot : null;
  const rawNumber = input.shirtNumber === undefined || input.shirtNumber === null || input.shirtNumber === "" ? null : Number(input.shirtNumber);
  if (rawNumber !== null && (!Number.isInteger(rawNumber) || rawNumber < 1 || rawNumber > 99)) throw new DomainError("Die Rückennummer liegt zwischen 1 und 99.");
  const name = input.name.replace(/\s+/g, " ").trim();
  if (name.length < 2 || name.length > 60) throw new DomainError("Der Name braucht 2 bis 60 Zeichen.");
  if (!(CITIES as readonly string[]).includes(input.city)) throw new DomainError("Bitte wähle eine Stadt.");
  if (!POSITIONS.includes(input.position)) throw new DomainError("Bitte wähle eine Position.");
  // Profil für Gäste (Entscheid t2q, Variante B): eigene Wahl, nur zusammen mit "für Mitglieder sichtbar"; Einschalten nur mit der Selbstauskunft "mindestens 18" (nicht gespeichert, kein Alter in der Datenbank)
  await db.transaction(async (tx) => {
  const [vorher] = await tx.select({ gast: users.profileGuestVisible, entschieden: users.profileGuestDecidedAt, rang: users.rankingsVisible }).from(users).where(eq(users.id, userId)).for("update"); // Vorzustand unter Zeilensperre (wie setzeGastProfil)
  const rang = input.rankingsVisible ?? vorher?.rang ?? true;
  // Das Alter steht nirgends in der Datenbank: wer sich wieder in die Ranglisten aufnehmen lässt, bestätigt "mindestens 18" (nicht gespeichert, wie bei der Gäste-Sichtbarkeit)
  if (rang && vorher && !vorher.rang && input.ueber18 !== true) throw new DomainError(RANG_ALTER_FEHLER);
  const e = entscheideGastProfil({ vorherGast: vorher?.gast ?? false, vorherEntschieden: Boolean(vorher?.entschieden), wahl: gastWahlAus(input.gastProfil), profilePublic: input.profilePublic, ueber18: input.ueber18 === true });
  if ("fehler" in e) throw new DomainError(e.fehler);
  const gastSichtbar = e.gast;
  const entschieden = e.entschieden ?? undefined; // erste ausdrückliche Wahl: der Hinweis "Profil für Gäste sichtbar machen?" verschwindet
  await tx
    .update(users)
    .set({ name, city: input.city, position: input.position, profilePublic: input.profilePublic, rankingsVisible: rang, profileGuestVisible: gastSichtbar, ...(entschieden ? { profileGuestDecidedAt: entschieden } : {}), bio, nickname, accentColor, shirtNumber: rawNumber, favoriteClub, strongFoot })
    .where(eq(users.id, userId));
  await audit(userId, "profile.update", "user", userId, { after: { city: input.city, position: input.position, profilePublic: input.profilePublic, rankingsVisible: rang, profileGuestVisible: gastSichtbar } }, tx);
  });
}

/** Nur "für angemeldete Mitglieder sichtbar" einschalten (Angebot auf "Mitspieler gesucht"); die Gäste-Sichtbarkeit bleibt eine eigene Wahl mit der Bestätigung "mindestens 18". */
export async function gibProfilFuerMitgliederFrei(userId: string) {
  const frei = await db.update(users).set({ profilePublic: true }).where(and(eq(users.id, userId), eq(users.profilePublic, false))).returning({ id: users.id });
  if (frei.length > 0) await audit(userId, "profile.update", "user", userId, { after: { profilePublic: true } });
}

/**
 * Nur die Wahl "Profil für Gäste sichtbar" ändern (Hinweis auf dem eigenen Profil, ohne die übrigen Profilfelder). Dieselben Regeln wie in den Einstellungen (entscheideGastProfil):
 * Einschalten nur mit der Selbstauskunft "mindestens 18" (nicht gespeichert) und nur bei Mitglieder-Sichtbarkeit; die erste Wahl setzt den Zeitpunkt.
 */
export async function setzeGastProfil(userId: string, wahlText: string, ueber18: boolean) {
  await db.transaction(async (tx) => {
    const [u] = await tx.select({ pub: users.profilePublic, gast: users.profileGuestVisible, entschieden: users.profileGuestDecidedAt }).from(users).where(eq(users.id, userId)).for("update");
    if (!u) throw new DomainError("Dieses Konto gibt es nicht mehr.");
    const wahl = gastWahlAus(wahlText);
    if (wahl === null) throw new DomainError("Bitte wähle Ja oder Nein.");
    const e = entscheideGastProfil({ vorherGast: u.gast, vorherEntschieden: Boolean(u.entschieden), wahl, profilePublic: u.pub, ueber18 });
    if ("fehler" in e) throw new DomainError(e.fehler);
    await tx.update(users).set({ profileGuestVisible: e.gast, ...(e.entschieden ? { profileGuestDecidedAt: e.entschieden } : {}) }).where(eq(users.id, userId));
    await audit(userId, "profile.update", "user", userId, { after: { profileGuestVisible: e.gast } }, tx);
  });
}

/** Alle Daten, die zu dieser Person gespeichert sind (Auskunft und Datenübertragbarkeit nach DSGVO). */
/**
 * Kartenzahlung im Datenexport (Vertrag 012, M4b, AC-16): Stripe-Kunden-ID, Anzeigedaten der Karte (Marke, letzte vier Ziffern), Mandat (Wortlaut und Zeit), Abbuchungen als Platz UND als Zahler,
 * Erstattungen, uebernommene Anteile (nur MEINE Einwilligung, ohne Namen Dritter) und eigene Zahlungsstreite. NICHT enthalten: die Zahlungsmittel-ID (reine technische ID) und Fremddaten
 * (Name des Zahlers bzw. Platz-Spielers einer Uebernahme).
 */
export async function exportCardData(userId: string) {
  const [profile] = await db
    .select({ customerId: paymentProfiles.stripeCustomerId, brand: paymentProfiles.cardBrand, last4: paymentProfiles.cardLast4, mandateText: paymentProfiles.mandateText, mandateAcceptedAt: paymentProfiles.mandateAcceptedAt })
    .from(paymentProfiles)
    .where(eq(paymentProfiles.userId, userId));
  const mandates = await db
    .select({ at: paymentSetupIntents.mandateAcceptedAt, text: paymentSetupIntents.mandateText, matchId: paymentSetupIntents.matchId, tournamentId: paymentSetupIntents.tournamentId, status: paymentSetupIntents.status })
    .from(paymentSetupIntents)
    .where(eq(paymentSetupIntents.userId, userId));
  const charges = await db
    .select({ matchId: paymentCharges.matchId, tournamentId: paymentCharges.tournamentId, amountCents: paymentCharges.amountCents, status: paymentCharges.status, createdAt: paymentCharges.createdAt, paymentIntentId: paymentCharges.paymentIntentId, seat: paymentCharges.userId, payer: paymentCharges.payerUserId })
    .from(paymentCharges)
    .where(or(eq(paymentCharges.userId, userId), eq(paymentCharges.payerUserId, userId)));
  const refunds = await db
    .select({ matchId: paymentRefunds.matchId, tournamentId: paymentRefunds.tournamentId, amountCents: paymentRefunds.amountCents, status: paymentRefunds.status, reason: paymentRefunds.reason, createdAt: paymentRefunds.createdAt })
    .from(paymentRefunds)
    .where(eq(paymentRefunds.userId, userId));
  const covers = await db
    .select({ matchId: matchParticipants.matchId, mandate: matchParticipants.coverMandateText, acceptedAt: matchParticipants.coverAcceptedAt })
    .from(matchParticipants)
    .where(eq(matchParticipants.coveredByUserId, userId));
  const tournamentCovers = await db
    .select({ tournamentId: tournamentPlayers.tournamentId, mandate: tournamentPlayers.coverMandateText, acceptedAt: tournamentPlayers.coverAcceptedAt })
    .from(tournamentPlayers)
    .where(eq(tournamentPlayers.coveredByUserId, userId));
  const disputes = await db
    .select({ disputeId: paymentDisputes.disputeId, matchId: paymentDisputes.matchId, tournamentId: paymentDisputes.tournamentId, amountCents: paymentDisputes.amountCents, status: paymentDisputes.status, reason: paymentDisputes.reason, createdAt: paymentDisputes.createdAt })
    .from(paymentDisputes)
    .where(eq(paymentDisputes.payerUserId, userId));
  return {
    stripeCustomerId: profile?.customerId ?? null,
    card: profile ? { brand: profile.brand, last4: profile.last4 } : null,
    mandate: profile?.mandateAcceptedAt ? { text: profile.mandateText, acceptedAt: profile.mandateAcceptedAt } : null,
    mandates,
    charges: charges.map((c) => ({
      matchId: c.matchId,
      tournamentId: c.tournamentId,
      amountCents: c.amountCents,
      status: c.status,
      createdAt: c.createdAt,
      paymentIntentId: c.paymentIntentId,
      // als Platz-Spieler: war ein anderer Zahler? (ohne Namen) / als Zahler: Anteil eines anderen uebernommen? (ohne Namen)
      role: c.payer === userId ? "payer_for_other" : c.payer ? "seat_covered_by_other" : "own",
    })),
    refunds,
    coversGiven: [...covers.map((c) => ({ ...c, tournamentId: null as string | null })), ...tournamentCovers.map((c) => ({ matchId: null as string | null, ...c }))],
    disputes,
  };
}

export async function exportMyData(userId: string) {
  const [user] = await db
    .select({ id: users.id, email: users.email, name: users.name, bio: users.bio, city: users.city, position: users.position, profilePublic: users.profilePublic, profileGuestVisible: users.profileGuestVisible, profileGuestDecidedAt: users.profileGuestDecidedAt, locale: users.locale, createdAt: users.createdAt, onboardedAt: users.onboardedAt, termsAcceptedAt: users.termsAcceptedAt, appleId: users.appleId })
    .from(users)
    .where(eq(users.id, userId));
  const [memberships, participations, myComments, stats, badges, reliability, ledger, myPayments, myReceipts, myNotifications, votes, myReviews] = await Promise.all([
    db.select({ team: teams.name, role: teamMembers.role, joinedAt: teamMembers.joinedAt }).from(teamMembers).innerJoin(teams, eq(teams.id, teamMembers.teamId)).where(eq(teamMembers.userId, userId)),
    db.select({ matchId: matchParticipants.matchId, readyAt: matchParticipants.readyAt, noShow: matchParticipants.noShow }).from(matchParticipants).where(eq(matchParticipants.userId, userId)),
    db.select({ targetType: comments.targetType, targetId: comments.targetId, body: comments.body, rating: comments.rating, status: comments.status, createdAt: comments.createdAt }).from(comments).where(eq(comments.authorId, userId)),
    db.select().from(playerStats).where(eq(playerStats.userId, userId)),
    db.select({ code: userBadges.code, awardedAt: userBadges.awardedAt }).from(userBadges).where(eq(userBadges.userId, userId)),
    db.select().from(userReliability).where(eq(userReliability.userId, userId)),
    db
      .select({ at: ledgerEntries.at, kind: ledgerEntries.kind, amountCents: ledgerEntries.amountCents, debit: ledgerEntries.debitAccount, credit: ledgerEntries.creditAccount, matchId: ledgerEntries.matchId, reason: ledgerEntries.reason })
      .from(ledgerEntries)
      .where(or(eq(ledgerEntries.debitUserId, userId), eq(ledgerEntries.creditUserId, userId))),
    db.select({ id: payments.id, amountCents: payments.amountCents, status: payments.status, createdAt: payments.createdAt }).from(payments).where(eq(payments.userId, userId)),
    db.select({ number: receipts.number, kind: receipts.kind, amountCents: receipts.amountCents, issuedAt: receipts.issuedAt }).from(receipts).where(eq(receipts.userId, userId)),
    db.select({ type: notifications.type, title: notifications.title, body: notifications.body, createdAt: notifications.createdAt }).from(notifications).where(eq(notifications.userId, userId)).limit(500),
    db.select({ matchId: mvpVotes.matchId, candidateId: mvpVotes.candidateId, at: mvpVotes.at }).from(mvpVotes).where(eq(mvpVotes.voterId, userId)),
    db
      .select({ venueId: venueReviews.venueId, matchId: venueReviews.matchId, tournamentId: venueReviews.tournamentId, floor: venueReviews.floor, changingRooms: venueReviews.changingRooms, cleanliness: venueReviews.cleanliness, showers: venueReviews.showers, parking: venueReviews.parking, body: venueReviews.body, status: venueReviews.status, createdAt: venueReviews.createdAt })
      .from(venueReviews)
      .where(eq(venueReviews.userId, userId)),
  ]);
  const card = await exportCardData(userId);
  // Anmeldeweg: nur ob Apple verknüpft ist, nie die Kennung selbst (sie ist ein technischer Schlüssel bei Apple)
  const { appleId, ...userOhneKennung } = user;
  return { exportedAt: new Date().toISOString(), card, user: { ...userOhneKennung, mitAppleAngemeldet: appleId !== null }, memberships, participations, comments: myComments, stats: stats[0] ?? null, badges, reliability: reliability[0] ?? null, ledger, payments: myPayments, receipts: myReceipts, notifications: myNotifications, mvpVotes: votes, venueReviews: myReviews };
}

/**
 * Löscht das Konto, indem alle persönlichen Angaben entfernt werden. Spiele, Ergebnisse und Buchungen bleiben ohne Personenbezug erhalten
 * (Belege und Buchungen müssen wir aufbewahren). Nicht möglich bei Guthaben, offenen Spielen oder wenn man das einzige Team-Admin eines Teams mit Mitspielern ist.
 */
const KONTO_WIEDERHOLEN = "Dein Konto wird gerade in einem Team oder Spiel geändert. Bitte versuche es in einem Moment noch einmal.";
const pgCode = (e: unknown): string | undefined => {
  let x = e as { code?: unknown; cause?: unknown } | undefined;
  for (let i = 0; i < 4 && x; i++) {
    if (typeof x.code === "string") return x.code;
    x = x.cause as typeof x;
  }
  return undefined;
};

/**
 * Konto löschen. Postgres bricht bei einem Sperrkonflikt eine Transaktion ab (Verklemmung 40P01, Team-Zeile besetzt 55P03 durch NOWAIT): das Konto bleibt dann unverändert, und der Mensch bekommt eine freundliche Meldung
 * statt eines rohen Datenbankfehlers. Bekannte, sehr enge Ausnahme (kein Datenschaden): ein gleichzeitiges Einfügen mit Spiel- und Team-Bezug (z. B. mutateLobby) hält das Spiel und braucht den Fremdschlüssel auf die
 * Team-Zeile, die dieser Pfad schon sperrt: Reihenfolge Spiel -> Team gegen Team -> Spiel; die Löschung lässt sich wiederholen.
 */
export async function deleteAccount(userId: string) {
  try {
    await loescheKonto(userId);
  } catch (e) {
    const code = pgCode(e);
    if (code === "40P01" || code === "55P03") throw new DomainError(KONTO_WIEDERHOLEN);
    throw e;
  }
}

async function loescheKonto(userId: string) {
  await db.transaction(async (tx) => {
    // Zuerst derselbe Advisory-Lock wie bei createCardSetup (Review M4b-1, Fund 3): Kartenanlage und Loeschung serialisieren, sonst legt ein paralleler Setup nach der Loeschung einen neuen Stripe-Kunden
    // mit der alten E-Mail an. Nie warten (wie dort): ist gerade eine Karteneinrichtung dran, bitte gleich noch einmal versuchen.
    const [adv] = (await tx.execute(sql`select pg_try_advisory_xact_lock(hashtextextended(${"card-setup:" + userId}, 0)) as ok`)).rows as { ok: boolean }[];
    if (!adv.ok) throw new DomainError("Deine Karte wird gerade eingerichtet. Bitte versuche es in einem Moment noch einmal.");

    // Backlog 291: die Hallen, zu denen das Konto Zugang hat, ZUERST sperren (Reihenfolge Halle -> Zugang -> Turnier -> Spiel -> Zeile -> Nutzer, docs/BETRIEB.md); ihre offenen Hallenanfragen werden unten bei den Spielen gesperrt.
    const hallenDesKontos = await hallenAnfragenDesKontos(tx, userId);
    await lockVenues(tx, hallenDesKontos.venueIds);
    // Zahlungszeilen des Nutzers (als Platz UND als Zahler, 012 M4b): Reihenfolge Spiel -> Abbuchungszeile -> payment_refunds -> Nutzer (Plan 5.2, wie applyChargeInTx und der Streit-Handler).
    // Welche Spiele und Zeilen das sind, steht ohne Sperre fest; gesperrt wird in dieser Reihenfolge, gelesen wird danach unter der Sperre.
    const myChargeIds = await tx.select({ id: paymentCharges.id, matchId: paymentCharges.matchId }).from(paymentCharges).where(or(eq(paymentCharges.userId, userId), eq(paymentCharges.payerUserId, userId)));
    const myRefundMatchIds = await tx.select({ matchId: paymentRefunds.matchId }).from(paymentRefunds).where(eq(paymentRefunds.userId, userId));
    const openIds = await tx
      .select({ id: matches.id })
      .from(matchParticipants)
      .innerJoin(matches, eq(matches.id, matchParticipants.matchId))
      .where(and(eq(matchParticipants.userId, userId), inArray(matches.status, ["lobby", "confirmed"])));
    const allMatchIds = [...new Set([...openIds.map((r) => r.id), ...myChargeIds.map((c) => c.matchId), ...myRefundMatchIds.map((r) => r.matchId)].filter((id): id is string => id !== null))].sort(); // Turnier-Zeilen (match_id leer) gehoeren nicht zu den Spielsperren (M5-5 behandelt sie)
    // Turniere (M5-5): alle Turniere, in denen der Nutzer spielt oder Zahlungszeilen hat (Platz, Zahler, Erstattung), ZUERST sperren (nach id sortiert), dann die Zeilen. Reihenfolge TURNIER -> SPIEL -> Zeile -> Nutzer (Backlog 144, docs/BETRIEB.md):
    // die Turniere kommen VOR den Spielen, wie in der Absage (Turnier -> Spiele); sonst waere Spiel -> Turnier gegen Turnier -> Spiel ein Zyklus (40P01).
    const tIdsFromCharges = myChargeIds.length === 0 ? [] : await tx.select({ id: paymentCharges.tournamentId }).from(paymentCharges).where(inArray(paymentCharges.id, myChargeIds.map((c) => c.id)));
    const tIdsFromRefunds = await tx.select({ id: paymentRefunds.tournamentId }).from(paymentRefunds).where(eq(paymentRefunds.userId, userId));
    const tIdsFromPlay = await tx.select({ id: tournamentPlayers.tournamentId }).from(tournamentPlayers).where(eq(tournamentPlayers.userId, userId));
    const tIdsFromGames = allMatchIds.length === 0 ? [] : await tx.select({ id: tournamentMatches.tournamentId }).from(tournamentMatches).where(inArray(tournamentMatches.matchId, allMatchIds)); // Turniere der betroffenen Spiele (Turnierspiele)
    const allTournamentIds = [...new Set([...tIdsFromCharges, ...tIdsFromRefunds, ...tIdsFromPlay, ...tIdsFromGames].map((r) => r.id).filter((id): id is string => id !== null))].sort();
    const lockedTournaments = allTournamentIds.length === 0 ? [] : await tx.select({ id: tournaments.id, status: tournaments.status }).from(tournaments).where(inArray(tournaments.id, allTournamentIds)).orderBy(tournaments.id).for("no key update");
    // Loeschsperre Turnier (M5-5, Entscheid t9), jetzt VOR den Spielen (R-T284 N1): wer in einem Turnier steht, das noch nicht beendet oder abgesagt ist (Anmeldung, Zahlungsphase, laeuft), kann das Konto nicht
    // loeschen. Gelesen unter der Turniersperre; so wartet dieser Pfad im laufenden Turnier nie auf ein Spiel, das der Ergebnis-Finalizer (Spiel -> Turnier) haelt.
    const mineInOpenTournament = new Set(tIdsFromPlay.map((r) => r.id));
    if (lockedTournaments.some((t) => mineInOpenTournament.has(t.id) && ["registration", "payment", "running"].includes(t.status))) {
      throw new DomainError("Du bist noch in einem Turnier eingetragen. Bitte melde dich zuerst ab oder warte, bis es beendet ist.");
    }
    // Backlog 405: die Team-Zeilen der Mitgliedschaften sperren (nach id sortiert), BEVOR die Nutzerzeile gesperrt wird (Reihenfolge Halle -> Turnier -> TEAM -> Spiel -> Zeile -> Nutzer): mergeTeams sperrt Team -> Spiele und
    // kopiert Mitglieder ins Zielteam; ohne diese Sperre löschte dieser Pfad nur die schon sichtbaren Zeilen, und ein gleichzeitig kopiertes Mitglied blieb als gelöschtes Konto im Zielteam stehen. Die Teamsperre kommt
    // VOR der Nutzerzeile: leaveTeam/removeMember halten Team und brauchen danach die Nutzerzeile (Benachrichtigung = Fremdschlüssel), die umgekehrte Reihenfolge wäre ein Zyklus. Gelesen wird erst ohne, dann unter der Sperre
    // (neues Team: nachsperren, solange noch keine Nutzersperre gehalten wird).
    const gesperrteTeams = new Set<string>();
    for (let durchgang = 0; durchgang < 5; durchgang++) {
      const ids = [...new Set((await tx.select({ teamId: teamMembers.teamId }).from(teamMembers).where(eq(teamMembers.userId, userId))).map((m) => m.teamId))].filter((id) => !gesperrteTeams.has(id)).sort();
      if (ids.length === 0) break;
      // NOWAIT: hier ist die Turniersperre schon gehalten, unter ihr wird nie blockierend gewartet (Absage/Finalizer: Turnier -> Spiel; mergeTeams hält ein Team und wartet auf ein Spiel: Dreierzyklus möglich). Ist ein Team
      // gerade besetzt, bricht die Löschung ab (55P03 -> freundliche Meldung, Konto unverändert). NO KEY UPDATE statt UPDATE: es hält mergeTeams/leaveTeam/removeMember (FOR UPDATE) fern, blockiert aber den Fremdschlüssel-Einfügen
      // (KEY SHARE) von joinLobby u. a. NICHT; sonst Verklemmung Team -> Spiel (diese Löschung, Spiel danach) gegen Spiel -> Team (joinLobby), belegt in konto-loeschen-halle-antwort-gleichzeitig.test.ts.
      await tx.select({ id: teams.id }).from(teams).where(inArray(teams.id, ids)).orderBy(teams.id).for("no key update", { noWait: true });
      for (const id of ids) gesperrteTeams.add(id);
    }
    // Spiele, die zu einem Turnier gehoeren (auch abgeschlossener/abgesagter Turniere), OHNE Warten sperren (Turnier -> Spiel, nie warten unter der Turniersperre); Teamspiele danach wie bisher blockierend
    const tournamentGameIds = allMatchIds.length === 0 ? [] : (await tx.select({ id: tournamentMatches.matchId }).from(tournamentMatches).where(inArray(tournamentMatches.matchId, allMatchIds))).map((r) => r.id).filter((id): id is string => id !== null);
    await lockGamesNoWait(tx, tournamentGameIds);
    // ZUERST alle betroffenen Spiele sperren (nach id sortiert, wie mergeTeams), DANN die Abbuchungs- und Erstattungszeilen, DANN die Nutzerzeile. Reihenfolge Spiel -> Nutzer wie in der Abbuchung (Phase A sperrt das Spiel
    // und nimmt beim Anlegen der Zeilen einen Schlüssel-Share auf die Nutzerzeile): so verklemmt sich nichts, und Phase A kann nicht zwischen die Prüfung und das Anonymisieren geraten.
    const lockedAll =
      allMatchIds.length === 0
        ? []
        : await tx
            .select({ id: matches.id, status: matches.status })
            .from(matches)
            .where(inArray(matches.id, allMatchIds))
            .orderBy(matches.id)
      // NO KEY UPDATE statt UPDATE: hält Phase A, claimNext und mutateLobby (FOR UPDATE/FOR SHARE) fern, verträgt sich aber mit Fremdschlüssel-Einfügern (Key-Share auf das Spiel,
      // z. B. manualRefund: Nutzer zuerst, dann Ledger-Eintrag mit match_id). So gibt es keinen Zyklus Nutzer -> Spiel gegen Spiel -> Nutzer.
      // (Backlog 405: die Team-Zeilen sind oben schon gesperrt, der frühere Rest-Zyklus mergeTeams Team -> Spiele gegen Spiel -> Team entfällt) Folge eines Sperrkonflikts wäre der Abbruch einer
      // der beiden Transaktionen (Deadlock-Erkennung), nichts wird beschädigt; siehe docs/BETRIEB.md.
            .for("no key update", { of: matches });
    // Backlog 291: Spiele mit einer offenen Hallenanfrage an eine Halle dieses Kontos (revokeAccessOfUser gibt sie unten frei) ebenfalls VOR der Nutzerzeile sperren (die Hallen sind oben schon gesperrt: Halle -> Spiel -> Nutzer):
    // answerHallRequest hält das Spiel und braucht beim Protokolleintrag einen Schlüssel-Share auf die Nutzerzeile; ohne diese Vorabsperre hielt dieser Pfad die Nutzerzeile und wartete auf das Spiel (Zyklus, 40P01).
    // Nicht Teil von lockedGames (das sind die Spiele des Nutzers selbst).
    const hallenSpiele = hallenDesKontos.matchIds.filter((id) => !allMatchIds.includes(id));
    if (hallenSpiele.length > 0) await tx.select({ id: matches.id }).from(matches).where(inArray(matches.id, hallenSpiele)).orderBy(matches.id).for("no key update");
    const lockedGames = lockedAll.filter((g) => ["lobby", "confirmed"].includes(g.status)); // offene Spiele, Stand beim Sperren
    // Abbuchungszeilen (sortiert), dann Erstattungszeilen (sortiert)
    const chargeIds = myChargeIds.map((c) => c.id).sort();
    const lockedCharges = chargeIds.length === 0 ? [] : await tx.select().from(paymentCharges).where(inArray(paymentCharges.id, chargeIds)).orderBy(paymentCharges.id).for("update");
    const lockedRefunds = await tx
      .select()
      .from(paymentRefunds)
      .where(chargeIds.length === 0 ? eq(paymentRefunds.userId, userId) : or(eq(paymentRefunds.userId, userId), inArray(paymentRefunds.chargeId, chargeIds)))
      .orderBy(paymentRefunds.id)
      .for("update");
    const [user] = await tx.select().from(users).where(eq(users.id, userId)).for("update");
    if (!user || user.bannedAt) throw new DomainError("Dieses Konto gibt es nicht mehr.");
    if (user.role !== "player") throw new DomainError("Dein Konto hat eine Admin-Rolle. Bitte lass sie zuerst entfernen.");

    if ((await walletBalance(tx, userId)) > 0) throw new DomainError("Du hast noch einen Restbetrag. Bitte melde dich beim Support: Er wird dort geklärt.");

    const open = await tx
      .select({ id: matches.id })
      .from(matchParticipants)
      .innerJoin(matches, eq(matches.id, matchParticipants.matchId))
      .where(and(eq(matchParticipants.userId, userId), inArray(matches.status, ["lobby", "confirmed"]), gt(matches.startsAt, new Date(Date.now() - 6 * 3_600_000))));
    if (open.length > 0) throw new DomainError("Du bist noch für ein offenes Spiel eingetragen. Bitte melde dich zuerst ab.");

    // Läuft für ein offenes Spiel (egal wie lange der Anstoß her ist) eine Kartenabbuchung, bleibt das Konto bis dahin bestehen: Löschen würde Bereit-Status und Spielablauf ändern.
    // Gelesen unter der Spielsperre von oben. Die Löschung läuft bis zur Klärung über den Support (Zeilen bleiben bis M3 offen, das Spiel wird nie automatisch abgesagt).
    for (const g of lockedGames) if (await hasChargeRows(tx, g.id)) throw new DomainError("Du hast ein laufendes Spiel mit Abbuchung. Bitte wende dich an den Support; die Löschung wird nach Klärung der Abbuchung durchgeführt.");

    // Laufende Zahlungen (Review M4b-1, Fund 2): eine Abbuchungszeile "pending" (als Platz oder Zahler) oder eine Erstattung "pending", die schon bei Stripe angekommen sein kann, wird noch mit Kunde und
    // PaymentIntent verbucht (resolveUnknown, Webhook); ohne Profil gaebe es keinen Kundenabgleich, und bei einem Zahler traefe es den Platz eines Dritten. Die Zeilen sind oben gesperrt, die Pruefung liest
    // den gesperrten Stand. Offene Spiele mit Zeilen prueft schon die Schleife oben (hasChargeRows).
    // Gemeint sind Zeilen, die schon an Stripe GEGANGEN sind (attempt_started_at gesetzt): ihr Ausgang ist offen und wird mit Kunde/PaymentIntent verbucht. Nie gesendete Zeilen in geschlossenen Spielen
    // fasst kein Versand mehr an (claimNext schliesst sie mit match_closed), die stoeren die Loeschung nicht.
    if (lockedCharges.some((c) => c.status === "pending" && c.attemptStartedAt !== null) || lockedRefunds.some((r) => r.status === "pending" && r.attemptStartedAt !== null)) {
      throw new DomainError("Du hast eine laufende Zahlung oder Erstattung. Bitte wende dich an den Support; die Löschung wird nach Klärung durchgeführt.");
    }
    // Zahlungsdaten (012 M4b, AC-16). Ein OFFENER Zahlungsstreit haelt die Loeschung auf (Beweismittel; Dauer und Zulaessigkeit sind eine Rechtsfrage, siehe docs/design/m4-plan.md): nur gelesen, keine Sperre.
    const myDisputes = await tx.select({ status: paymentDisputes.status }).from(paymentDisputes).where(eq(paymentDisputes.payerUserId, userId));
    if (myDisputes.some((d) => isDisputeOpen(d.status))) throw new DomainError("Zu einer deiner Zahlungen läuft ein Zahlungsstreit. Bitte wende dich an den Support; die Löschung wird nach Klärung durchgeführt.");
    // Auftrag fuer den Stripe-Kunden anlegen UND Profil samt Mandat loeschen: in DERSELBEN Transaktion wie die Anonymisierung. Die Kunden-ID steht danach nur noch im Auftrag; den Stripe-Aufruf
    // (Netz) macht der Job runErasureTasks, nie diese Transaktion.
    // Sperrreihenfolge wie der Webhook setup_intent.succeeded (Review M4b-1, Fund 1): ERST die Zeilen von payment_setup_intents, DANN das Profil (sonst Verklemmung)
    await tx.select({ id: paymentSetupIntents.id }).from(paymentSetupIntents).where(eq(paymentSetupIntents.userId, userId)).orderBy(paymentSetupIntents.id).for("update");
    const [cardProfile] = await tx.select({ customerId: paymentProfiles.stripeCustomerId }).from(paymentProfiles).where(eq(paymentProfiles.userId, userId)).for("update");
    if (cardProfile) {
      await tx.insert(paymentErasureTasks).values({ userId, stripeCustomerId: cardProfile.customerId }).onConflictDoNothing({ target: paymentErasureTasks.userId });
    }
    await tx.delete(paymentSetupIntents).where(eq(paymentSetupIntents.userId, userId));
    await tx.delete(paymentProfiles).where(eq(paymentProfiles.userId, userId));

    // Beweisprotokoll (009 M3, Plan 14.1): Personenfelder des Kontos loesen (Zeile und Hash bleiben, die Kette bleibt gueltig). evidence_actor hat KEINEN Fremdschluessel auf users
    // (users wird oft FOR UPDATE gesperrt, ein FK braechte den Deadlock-Zyklus mit der COMMIT-Zaehlersperre); darum loescht diese Regel user_id, name und email ausdruecklich.
    // Nachlieferung (Plan 16g.6): ERST der Klartext der Begruendungen der Eintraege dieses Kontos (Nebentabelle, Commitment im Hash bleibt), DANN evidence_actor leeren; Zusage-Bestaetiger der Turniere loesen.
    await tx.execute(sql`delete from booking_evidence_reason_text where evidence_id in (select evidence_id from evidence_actor where user_id = ${userId})`);
    await tx.update(evidenceActor).set({ userId: null, name: null, email: null }).where(eq(evidenceActor.userId, userId));
    await tx.execute(sql`update tournaments set venue_confirmed_by = null where venue_confirmed_by = ${userId}`);

    const mine = await tx.select({ teamId: teamMembers.teamId, role: teamMembers.role }).from(teamMembers).where(eq(teamMembers.userId, userId));
    // unter den Teamsperren neu gelesen (Backlog 405): ein Team, das erst jetzt dazugekommen ist, ist nicht gesperrt und darf hier nicht mehr nachgesperrt werden (Nutzerzeile gehalten: Zyklusgefahr); bitte wiederholen
    if (mine.some((m) => !gesperrteTeams.has(m.teamId))) throw new DomainError(KONTO_WIEDERHOLEN);
    for (const m of mine.filter((x) => x.role === "admin")) {
      const others = await tx.select({ userId: teamMembers.userId, role: teamMembers.role }).from(teamMembers).where(and(eq(teamMembers.teamId, m.teamId), sql`${teamMembers.userId} <> ${userId}`));
      if (others.length > 0 && !others.some((o) => o.role === "admin")) throw new DomainError("Du bist der einzige Admin eines Teams mit weiteren Spielern. Bitte mache zuerst jemanden zum Admin.");
      if (others.length === 0) {
        // wie beim Auflösen eines Teams (team-admin.ts): offene Ausschreibungen und Warteschlange enden mit dem Team
        await tx.update(matchRequests).set({ status: "cancelled" }).where(and(eq(matchRequests.teamId, m.teamId), eq(matchRequests.status, "open")));
        await tx.update(matchmakingQueue).set({ status: "cancelled" }).where(and(eq(matchmakingQueue.teamId, m.teamId), eq(matchmakingQueue.status, "waiting")));
        await tx.update(teams).set({ archivedAt: new Date() }).where(eq(teams.id, m.teamId));
      }
    }

    await tx.delete(teamMembers).where(eq(teamMembers.userId, userId));
    await tx.delete(comments).where(eq(comments.authorId, userId));
    // Hallenbewertungen (010 M1, Entscheid t2q 2026-11-24): Text ENTFERNEN, Nutzerbezug loeschen; nur die Zahlen bleiben anonym im Durchschnitt. Das Konto wird nie geloescht (nur anonymisiert), der Fremdschluessel ON DELETE SET NULL wirkt hier nie.
    await tx.update(venueReviews).set({ body: null, userId: null }).where(eq(venueReviews.userId, userId));
    await tx.delete(media).where(and(eq(media.ownerId, userId), inArray(media.kind, ["avatar", "match_photo"])));
    await tx.delete(notifications).where(eq(notifications.userId, userId));
    await tx.execute(sql`delete from push_subscriptions where user_id = ${userId}`);
    await tx.execute(sql`delete from notification_prefs where user_id = ${userId}`);
    await tx.delete(mvpVotes).where(or(eq(mvpVotes.voterId, userId), eq(mvpVotes.candidateId, userId)));
    await tx.delete(userBadges).where(eq(userBadges.userId, userId));
    await tx.delete(playerStats).where(eq(playerStats.userId, userId));
    await tx.delete(userReliability).where(eq(userReliability.userId, userId));
    // Turniere (M5-5): die Einwilligung zu "Anteil uebernehmen" (Textschluessel und Zeit) gehoert zur Person und wird aufgeraeumt, als Uebernehmer UND als Platz; die Plaetze selbst bleiben (Buchungsnachweis)
    await tx.update(tournamentPlayers).set({ coveredByUserId: null, coverMandateText: null, coverAcceptedAt: null }).where(or(eq(tournamentPlayers.coveredByUserId, userId), eq(tournamentPlayers.userId, userId)));
    // Plätze in Spielen mit Abbuchungszeilen (z. B. abgesagt, abgerechnet) bleiben unberührt: Bereit gehört zum Nachweis der Abbuchung
    await tx.update(matchParticipants).set({ readyAt: null }).where(and(eq(matchParticipants.userId, userId), sql`not exists (select 1 from payment_charges c where c.match_id = ${matchParticipants.matchId})`));

    await revokeAccessOfUser(tx, userId); // Betreiber-Zugänge und Einladungen entziehen (011 M1), vor der Anonymisierung
    await tx
      .update(users)
      .set({
        name: "Gelöschter Nutzer",
        email: `geloescht-${userId}@geloescht.invalid`,
        googleId: null,
        appleId: null, // Anmeldeverknüpfung lösen (die Kennung belebt das gelöschte Konto nie wieder)
        avatarUrl: null,
        city: null,
        bio: null,
        nickname: null,
        accentColor: null,
        shirtNumber: null,
        favoriteClub: null,
        strongFoot: null,
        position: null,
        isVerifiedPro: false,
        profilePublic: false,
        profileGuestVisible: false,
        bannedAt: new Date(),
      })
      .where(eq(users.id, userId));
    await audit(userId, "account.delete", "user", userId, {}, tx);
  });
}
