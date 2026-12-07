// Benachrichtigung bei fehlgeschlagener Abbuchung (Vertrag 012, M3b AC-1). Empfänger sind NUR der Betroffene und der Captain/Veranstalter seines Teams
// (AC-12/AC-20: nie Dritte). Die Nachricht landet in der Outbox (notifications) in der Transaktion des Aufrufers; Push und Mail verschickt der Zustell-Job,
// hier gibt es keinen Netzaufruf.
import { and, eq, inArray, isNull } from "drizzle-orm";
import { matchParticipants, matches, notifications, users } from "@/db/schema";
import { chargeFailureText, needsBankConfirmation } from "@/lib/charge-failure-text";
import { graceText } from "@/lib/grace";
import { RUECKBUCHUNG_ZUSATZ_DE } from "@/lib/rueckbuchung-zusatz";
import { formatEuro } from "@/lib/money";
import { teamName } from "../names";
import { notifyUsers, teamAdminIds } from "../notifications";
import type { Tx } from "../tx";

/** Gesperrte Nutzer bekommen keine Nachricht (weder Eintrag noch Push noch Mail). */
async function notBanned(tx: Tx, ids: string[]): Promise<string[]> {
  if (ids.length === 0) return [];
  const rows = await tx.select({ id: users.id }).from(users).where(and(inArray(users.id, ids), isNull(users.bannedAt)));
  return rows.map((r) => r.id);
}

/** Der Text mit beiden Schreibweisen der Frist (Fristtag = heute oder anderer Tag). */
export function schreibweisen(body: string, grace: Date): string[] {
  const jetzt = graceText(grace);
  return [...new Set([body, body.replace(jetzt, graceText(grace, grace)), body.replace(jetzt, graceText(grace, new Date(0)))])];
}

async function schonGemeldet(tx: Tx, userId: string, url: string, bodies: string[]): Promise<boolean> {
  const [z] = await tx.select({ id: notifications.id }).from(notifications).where(and(eq(notifications.userId, userId), eq(notifications.type, "payment"), eq(notifications.url, url), inArray(notifications.body, bodies))).limit(1);
  return Boolean(z);
}

export async function notifyChargeProblem(tx: Tx, row: { matchId: string; userId: string; payerUserId?: string | null; amountCents: number }, code: string | null, grace: Date | null = null): Promise<void> {
  // Betroffener = der ZAHLER (Variante B: bei einer Uebernahme der Spieler, dessen Karte belastet wird), sonst der Spieler des Platzes. Der Platzhalter A bekommt nichts.
  const who = row.payerUserId ?? row.userId;
  const [game] = await tx.select({ home: matches.homeTeamId, away: matches.awayTeamId }).from(matches).where(eq(matches.id, row.matchId));
  if (!game) return;
  const [seat] = await tx.select({ teamId: matchParticipants.teamId }).from(matchParticipants).where(and(eq(matchParticipants.matchId, row.matchId), eq(matchParticipants.userId, who)));
  // Captain = Admin des Teams des Betroffenen; ohne Team (Privatspiel, noch nicht eingeteilt) der Veranstalter = Admin des Heimteams
  const captains = await notBanned(tx, await teamAdminIds(tx, seat?.teamId ?? game.home));
  const [victimActive] = await notBanned(tx, [who]);
  const [victim] = await tx.select({ name: users.name, nickname: users.nickname }).from(users).where(eq(users.id, who));
  const [home, away] = [await teamName(tx, game.home), await teamName(tx, game.away)];
  const reason = chargeFailureText(code);
  const bank = needsBankConfirmation(code);
  const amount = formatEuro(row.amountCents);
  const url = `/lobby/${row.matchId}`;
  const label = `${home} gegen ${away}`;
  const forVictim = grace ? ` Du hast ${graceText(grace)} Zeit. Klappt das nicht, wird das Spiel abgesagt und allen alles erstattet. ${RUECKBUCHUNG_ZUSATZ_DE}` : ""; // Warteliste-Umbau B: kein Nachrücken, nach dem Fenster Absage
  const forCaptain = grace ? ` Der Spieler hat ${graceText(grace)} Zeit. Sonst wird das Spiel abgesagt und allen alles erstattet. ${RUECKBUCHUNG_ZUSATZ_DE}` : "";

  const victimBody = `${label}: Die Abbuchung von ${amount} ist nicht durchgegangen. ${reason} Öffne die Lobby und ändere deine Karte (Karte ändern), damit du dabei bleibst.${forVictim}`;
  const captainBody = `${label}: Bei ${victim?.nickname ?? victim?.name ?? "einem Spieler"} ist die Abbuchung von ${amount} nicht durchgegangen. ${reason} Der Spieler kann in der Lobby seine Karte ändern.${forCaptain}`;
  // Dedupe: derselbe Grund mit derselben Frist wird nicht ein zweites Mal gemeldet (Retry nach Fehlschlag); ohne Zeitlimit. Die Frist steht im Text relativ zu "heute" (bis 18:00 Uhr / bis 18:00 Uhr am 12.12.), daher beide Schreibweisen prüfen.
  const offen = async (userId: string, body: string): Promise<boolean> => !(await schonGemeldet(tx, userId, url, grace ? schreibweisen(body, grace) : [body]));
  const victimIds = victimActive && (await offen(victimActive, victimBody)) ? [victimActive] : [];
  const captainIds: string[] = [];
  for (const id of captains.filter((c) => c !== who)) if (await offen(id, captainBody)) captainIds.push(id);
  await notifyUsers(
    victimIds,
    {
      type: "payment",
      title: bank ? "Freigabe deiner Zahlung nötig" : "Abbuchung fehlgeschlagen",
      body: victimBody,
      url,
    },
    tx,
  );
  await notifyUsers(
    captainIds,
    {
      type: "payment",
      title: bank ? "Zahlung braucht Freigabe" : "Abbuchung fehlgeschlagen",
      body: captainBody,
      url,
    },
    tx,
  );
}
