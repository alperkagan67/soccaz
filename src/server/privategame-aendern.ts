import { and, asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { matchParticipants, matches, teamMembers, teams } from "@/db/schema";
import { venues } from "@/db/schema-finance";
import { gameInvites, matchHallRequests, matchVetoHalls } from "@/db/schema-matchmaking";
import { audit } from "./audit";
import { DEFAULT_LOCALE, translate, type Locale } from "@/lib/i18n";
import { hatBuchbareHalle } from "@/lib/spielort";
import { geldGebunden } from "./geld-gebunden";
import { assertMinLead, assertMinLeadHalle } from "./min-lead";
import { matchParticipantIds, notifyUsers } from "./notifications";
import { DomainError } from "./teams";
import { startHallCheck } from "./veto";
import { venueHasActiveAccess } from "./venue-access-rules";

export const AENDERN_VERBOTEN = "Nur der Veranstalter kann Halle und Termin ändern.";
export const AENDERN_GELD = "Es ist schon Geld gebunden: Halle und Termin lassen sich nicht mehr ändern. Bitte wende dich an den Support.";
const INVITE_DAYS_AFTER_START = 1;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export type PrivateChange = { venueId?: string | null; venueText?: string; startsAt?: Date; locale?: Locale };

/**
 * Der Veranstalter ändert Halle und/oder Termin seines Privatspiels in EINER Aktion (Vertrag 011 AC-16, Entscheid des Orchestrators: eigener Weg, kein Abstimmen).
 * Nur der Veranstalter (Captain des Heim-Teams); das Spiel wird gesperrt (FOR UPDATE); schon gebundenes Geld (geldGebunden) sperrt die Änderung ganz.
 * Idempotent: dieselben Angaben ändern nichts (außer das Spiel wartet nach einer Absage auf eine Neuwahl). "Bereit" und Bestätigungen werden zurückgesetzt.
 */
export async function aenderePrivatspiel(userId: string, matchId: string, change: PrivateChange): Promise<{ changed: boolean }> {
  return db.transaction(async (tx) => {
    // Sperrreihenfolge Halle -> Spiel (Backlog 400, docs/BETRIEB.md): der Hallen-Check unten sperrt die Halle; stünde diese Sperre NACH der Spielsperre, verklemmte sie mit dem Entzug des Hallenzugangs
    // (Halle -> Spiele mit offener Anfrage). NO KEY UPDATE wie startHallCheck: schließt den Entzug (FOR UPDATE) aus, blockiert aber Fremdschlüssel auf die Halle nicht.
    const [vorher] = await tx.select({ kind: matches.kind, venueId: matches.venueId }).from(matches).where(eq(matches.id, matchId));
    const hallen = vorher?.kind === "private" ? [...new Set([change.venueId, vorher.venueId].filter((x): x is string => typeof x === "string" && UUID.test(x)))].sort() : [];
    if (hallen.length) await tx.select({ id: venues.id }).from(venues).where(inArray(venues.id, hallen)).orderBy(asc(venues.id)).for("no key update");

    const [m] = await tx.select().from(matches).where(eq(matches.id, matchId)).for("update");
    if (!m || m.kind !== "private") throw new DomainError(AENDERN_VERBOTEN);
    const [admin] = await tx.select({ role: teamMembers.role }).from(teamMembers).where(and(eq(teamMembers.teamId, m.homeTeamId), eq(teamMembers.userId, userId), eq(teamMembers.role, "admin")));
    if (!admin) throw new DomainError(AENDERN_VERBOTEN);
    if (m.status !== "lobby") throw new DomainError("Das Spiel kann nicht mehr geändert werden.");
    if (await geldGebunden(tx, m)) throw new DomainError(AENDERN_GELD);

    // Wartet das Spiel nach einer Absage auf die Neuwahl, muss die Halle ausdrücklich genannt werden (sonst würde aus der Halle mit Zugang stillschweigend Freitext ohne Anfrage)
    if (m.schedulingOpen && change.venueId === undefined && change.venueText === undefined) throw new DomainError(translate(change.locale ?? DEFAULT_LOCALE, "spielort.nochmal"));
    const startsAt = change.startsAt ?? m.startsAt;
    let hall: { id: string; name: string } | null = null;
    if (change.venueId) {
      const [zeile] = await tx.select({ id: venues.id, name: venues.name, active: venues.active, approvalStatus: venues.approvalStatus }).from(venues).where(eq(venues.id, change.venueId));
      if (!zeile || !hatBuchbareHalle(zeile)) throw new DomainError("Diese Halle gibt es nicht oder sie ist nicht freigegeben.");
      hall = { id: zeile.id, name: zeile.name };
    } else if (change.venueId === undefined && m.venueId) {
      [hall = null] = await tx.select({ id: venues.id, name: venues.name }).from(venues).where(eq(venues.id, m.venueId));
    }
    const text = hall ? hall.name : (change.venueText ?? (change.venueId === null ? "" : m.venueText ?? "")).trim().slice(0, 120);
    if (!hall && !text) throw new DomainError(translate(change.locale ?? DEFAULT_LOCALE, "spielort.waehleHalle"));
    const mitZugang = hall ? await venueHasActiveAccess(hall.id, tx) : false;
    if (mitZugang) assertMinLeadHalle(startsAt);
    else assertMinLead(startsAt);

    const gleich = startsAt.getTime() === m.startsAt.getTime() && (hall && !mitZugang ? hall.id : null) === (m.venueId ?? null) && text === (m.venueText ?? "") && !m.schedulingOpen;
    if (gleich) return { changed: false };

    await tx.delete(matchHallRequests).where(eq(matchHallRequests.matchId, m.id));
    await tx.delete(matchVetoHalls).where(eq(matchVetoHalls.matchId, m.id)); // sonst bliebe die zugesagte alte Halle im Spiel und finishVeto könnte sie statt der neuen wählen
    await tx.update(matchParticipants).set({ readyAt: null }).where(eq(matchParticipants.matchId, m.id));
    await tx
      .update(matches)
      .set({
        startsAt,
        venueText: text,
        venueId: hall && !mitZugang ? hall.id : null,
        homeFinalAt: null,
        awayFinalAt: null,
        vetoStatus: "none",
        vetoTurnDeadline: null,
        schedulingOpen: false,
        schedulingDeadline: null,
      })
      .where(eq(matches.id, m.id));
    await tx.update(gameInvites).set({ expiresAt: new Date(startsAt.getTime() + INVITE_DAYS_AFTER_START * 86_400_000) }).where(eq(gameInvites.matchId, m.id));
    await audit(userId, "private.change", "match", m.id, { after: { startsAt, ...(hall ? { venueId: hall.id } : {}) } }, tx);
    if (hall && mitZugang) {
      const [fresh] = await tx.select().from(matches).where(eq(matches.id, m.id));
      const [home] = await tx.select({ city: teams.city }).from(teams).where(eq(teams.id, m.homeTeamId));
      await startHallCheck(tx, fresh, home?.city ?? "Andere (NRW)", new Date(), { nurHalle: hall.id });
    }
    const others = (await matchParticipantIds(tx, m.id)).filter((id) => id !== userId);
    await notifyUsers(others, { type: "match.found", title: "Privatspiel geändert", body: "Halle oder Termin wurden geändert. Bitte prüfe die Lobby und mach dich neu bereit.", url: `/lobby/${m.id}` }, tx);
    return { changed: true };
  });
}
