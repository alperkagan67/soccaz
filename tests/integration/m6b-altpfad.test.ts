import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { auditLog, matchParticipants, matches } from "@/db/schema";
import { ledgerEntries } from "@/db/schema-finance";
import { ALTGELD_ABSAGE_HINWEIS, ALTGELD_PLATZ_GESPERRT, BEZAHLUNG_NICHT_MOEGLICH } from "@/server/wallet";
import { LOBBY_PAUSE_TEXT } from "@/lib/lobby-pause";
import { cancelMatch, finalConfirm, leaveLobby, removeParticipant, setReady } from "@/server/lobby";
import { closeLobbiesAtDeadline } from "@/server/scheduled";
import { setSetting } from "@/server/settings";
import { abortDeadline, fixDeadline } from "@/lib/deadlines";
import { JOBS, SCHEDULE } from "@/server/jobs";
import { addPlayer, cleanup, makeMatch, reloadMatch } from "./helpers";

// 012 M6b (1c-ii-b): Es gibt keinen Guthaben-Weg mehr. Bezahlt wird nur per Karte; ist die Karte abgeschaltet (Zahlungen AN, Karte AUS), ist Bezahlen
// gerade nicht möglich (Backlog 209). Nichts wird vom Guthaben gebucht, abgerechnet oder erstattet.

const schalter = async (payments: boolean, card: boolean) => {
  await setSetting(null, "payments_enabled", payments);
  await setSetting(null, "card_payments_enabled", card);
};
beforeEach(() => schalter(true, false));
afterAll(async () => {
  await schalter(false, false);
  await cleanup();
});

const buchungen = (matchId: string) => db.select().from(ledgerEntries).where(eq(ledgerEntries.matchId, matchId));
const platz = async (matchId: string, userId: string) => (await db.select().from(matchParticipants).where(and(eq(matchParticipants.matchId, matchId), eq(matchParticipants.userId, userId))))[0];

/** Privatspiel (Veranstalter ist Admin beider Teams) mit vier Spielern je Team. */
async function privatspiel(hoursAhead: number, priceCents = 8000) {
  const m = await makeMatch({ hoursAhead, priceCents, costCents: priceCents });
  await db.update(matches).set({ kind: "private" }).where(eq(matches.id, m.match.id));
  const alle = [m.adminA, m.adminB];
  for (let i = 0; i < 3; i++) alle.push(await addPlayer(m.match.id, m.home.id), await addPlayer(m.match.id, m.away.id));
  return { ...m, alle };
}

describe("Zahlungen AN, Karte AUS: Bezahlen ist gerade nicht möglich", () => {
  it("neues Bereit wird mit dem Text der Bezahlpause abgewiesen; nichts gebucht, nicht bereit", async () => {
    const m = await makeMatch({ hoursAhead: 72, priceCents: 8000, costCents: 8000 });
    await expect(setReady(m.adminA.id, m.match.id, true)).rejects.toThrow(LOBBY_PAUSE_TEXT);
    expect((await platz(m.match.id, m.adminA.id)).readyAt).toBeNull();
    expect(await buchungen(m.match.id)).toHaveLength(0);
    expect(BEZAHLUNG_NICHT_MOEGLICH).not.toMatch(/Guthaben|Support|Aufladen/);
    expect(LOBBY_PAUSE_TEXT).not.toMatch(/Guthaben|Support|Aufladen/); // der in der Pause geworfene Text
  });

  it("die letzte Bestätigung wird abgewiesen, nichts fixiert, nichts abgerechnet (auch bei kurzem Vorlauf)", async () => {
    const m = await privatspiel(30);
    await expect(finalConfirm(m.adminA.id, m.match.id)).rejects.toThrow(LOBBY_PAUSE_TEXT);
    const nach = await reloadMatch(m.match.id);
    expect([nach.homeFinalAt, nach.finalShareCents, nach.settledAt]).toEqual([null, null, null]);
    expect(await buchungen(m.match.id)).toHaveLength(0);
  });

  it("ein kostenloses Spiel bleibt bedienbar: Bereit und Bestätigen ohne Buchung", async () => {
    const m = await privatspiel(30, 0);
    for (const p of m.alle) await setReady(p.id, m.match.id, true);
    await finalConfirm(m.adminA.id, m.match.id);
    expect((await reloadMatch(m.match.id)).homeFinalAt).not.toBeNull();
    expect(await buchungen(m.match.id)).toHaveLength(0);
  });
});

describe("Frist-Job und Absage ohne Guthaben", () => {
  it("Kartenspiel zur Frist nicht bereit: Absage, Grund nennt keine Erstattung, keine Buchung", async () => {
    await schalter(true, true);
    const m = await makeMatch({ hoursAhead: 100, priceCents: 8000, costCents: 8000 });
    await closeLobbiesAtDeadline(new Date(Math.max(fixDeadline(m.match.startsAt).getTime(), abortDeadline(m.match.startsAt).getTime()) + 60_000));
    const nach = await reloadMatch(m.match.id);
    expect(nach.status).toBe("cancelled");
    expect(nach.cancelReason).toMatch(/nichts abgebucht/);
    expect(nach.cancelReason).not.toMatch(/Anteil zurück|bezahlt/);
    expect(await buchungen(m.match.id)).toHaveLength(0);
  });

  it("eine Absage durch den Captain bewegt kein Geld", async () => {
    const m = await makeMatch({ hoursAhead: 72, priceCents: 8000, costCents: 8000 });
    await cancelMatch(m.adminA.id, m.match.id, "Halle gesperrt");
    expect((await reloadMatch(m.match.id)).status).toBe("cancelled");
    expect(await buchungen(m.match.id)).toHaveLength(0);
  });

  it("den Abrechnungs-Job gibt es nicht mehr", () => {
    expect(Object.keys(JOBS)).not.toContain("settle-matches");
    expect(Object.keys(SCHEDULE)).not.toContain("settle-matches");
  });
});

describe("Altgeld (paid_cents > 0): wird nie gelöscht und nie still übergangen", () => {
  async function mitAltgeld() {
    const m = await makeMatch({ hoursAhead: 72, priceCents: 8000, costCents: 8000 });
    const p = await addPlayer(m.match.id, m.home.id);
    await db.update(matchParticipants).set({ paidCents: 800 }).where(and(eq(matchParticipants.matchId, m.match.id), eq(matchParticipants.userId, p.id)));
    return { ...m, p };
  }
  const uebersprungen = (matchId: string) => db.select().from(auditLog).where(and(eq(auditLog.action, "match.refund_skipped"), eq(auditLog.entityId, matchId)));

  it("Abmelden und Entfernen werden abgewiesen; der Platz bleibt als Beleg", async () => {
    const m = await mitAltgeld();
    await expect(leaveLobby(m.p.id, m.match.id)).rejects.toThrow(ALTGELD_PLATZ_GESPERRT);
    await expect(removeParticipant(m.adminA.id, m.match.id, m.p.id)).rejects.toThrow(ALTGELD_PLATZ_GESPERRT);
    expect((await platz(m.match.id, m.p.id)).paidCents).toBe(800);
  });

  it("ein Platz ohne Altgeld im selben Spiel kann sich weiter abmelden", async () => {
    const m = await mitAltgeld();
    await leaveLobby(m.adminB.id, m.match.id);
    expect(await platz(m.match.id, m.adminB.id)).toBeUndefined();
  });

  it("Absage durch den Captain: Platz bleibt, Grund nennt den Support, Protokoll mit Anzahl und Betrag ohne Personendaten, keine Buchung", async () => {
    const m = await mitAltgeld();
    await cancelMatch(m.adminA.id, m.match.id, "Halle gesperrt");
    expect((await reloadMatch(m.match.id)).cancelReason).toBe(`Halle gesperrt ${ALTGELD_ABSAGE_HINWEIS}`);
    expect((await platz(m.match.id, m.p.id)).paidCents).toBe(800);
    const [eintrag, ...rest] = await uebersprungen(m.match.id);
    expect(rest).toHaveLength(0);
    expect(eintrag.after).toMatchObject({ rows: 1, amountCents: 800 });
    expect(JSON.stringify(eintrag.after)).not.toContain(m.p.id);
    expect(await buchungen(m.match.id)).toHaveLength(0);
  });

  it("auch ein schon abgerechnetes Altspiel mit künftigem Anstoß: Hinweis und Protokoll bei der Absage", async () => {
    const m = await mitAltgeld();
    await db.update(matches).set({ legacyShareModel: true, settledAt: new Date() }).where(eq(matches.id, m.match.id));
    await cancelMatch(m.adminA.id, m.match.id, "Halle gesperrt");
    expect((await reloadMatch(m.match.id)).cancelReason).toBe(`Halle gesperrt ${ALTGELD_ABSAGE_HINWEIS}`);
    expect((await uebersprungen(m.match.id))[0].after).toMatchObject({ rows: 1, amountCents: 800 });
    expect((await platz(m.match.id, m.p.id)).paidCents).toBe(800);
  });

  it("Absage ohne Altgeld: kein Zusatz, kein Protokolleintrag", async () => {
    const m = await makeMatch({ hoursAhead: 72, priceCents: 8000, costCents: 8000 });
    await cancelMatch(m.adminA.id, m.match.id, "Halle gesperrt");
    expect((await reloadMatch(m.match.id)).cancelReason).toBe("Halle gesperrt");
    expect(await uebersprungen(m.match.id)).toHaveLength(0);
  });
});
