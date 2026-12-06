import { createHash } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { connection } from "next/server";
import { db } from "@/db";
import { users } from "@/db/schema";
import { settings } from "@/db/schema-finance";
import { isOwner } from "@/lib/roles";
import { audit } from "./audit";
import { notifyResumedGames } from "./pause-notify";
import { bookingStaffIds } from "./booking";
import { notifyUsers } from "./notifications";
import { DomainError } from "./teams";

// Notschalter Kartenzahlung (t2q/t2s): `card_payments_enabled` AUS = Zahlungen PAUSIERT (Entscheid D): nicht kostenlos; Beitritt moeglich, "Bereit" und letzte Bestaetigung gesperrt ("Bezahlung ist gerade nicht moeglich"), Turniere "Zahlungen sind gerade pausiert"; faellige Abbuchungen warten, Turniere frieren ein (Alarm nach 6 Stunden), Plaetze mit Altgeld bleiben stehen. NUR Admin 1 darf schalten (die Funktion prueft das selbst).
// Protokoll: audit_log (card_switch.on/off) mit before/after, Grund im Klartext UND als SHA-256 (Commitment), ohne Personendaten; die Einstellung selbst traegt updated_at/updated_by ("seit wann").
export const CARD_SWITCH_KEY = "card_payments_enabled";

/** Steuerzeichen und Zeilenumbrueche raus (der Grund steht im Audit und in der Anzeige). */
const stripControl = (x: string) => x.replace(/[\u0000-\u001F\u007F]/g, " ").replace(/ {2,}/g, " ");

export type CardSwitchState = { enabled: boolean; since: Date | null; neverSwitched: boolean };

/** Zustand und seit wann (Zeitpunkt der letzten Aenderung). Ohne Zeile: Standard AUS, "noch nie geschaltet". */
export async function getCardSwitch(): Promise<CardSwitchState> {
  await connection();
  const [row] = await db.select({ value: settings.value, updatedAt: settings.updatedAt }).from(settings).where(eq(settings.key, CARD_SWITCH_KEY));
  if (!row) return { enabled: false, since: null, neverSwitched: true };
  return { enabled: row.value === true, since: row.updatedAt, neverSwitched: false };
}

/**
 * Schaltet die Kartenzahlung ein oder aus. Nur Admin 1 (nicht Admin 2, nicht finance); Grund 3 bis 200 Zeichen (bereinigt) und Bestaetigung der Folgen sind Pflicht; eine Transaktion unter
 * Sperre (genau ein Gewinner bei gleichzeitigen Klicks); "steht schon auf ..." wird abgewiesen.
 */
/** Pausen ab dieser Dauer bekommen beim Wiedereinschalten einen Hinweis an alle nicht gesperrten Admins (Fristen und Fenster wurden in dieser Zeit nicht abgesagt, aber vieles kann sich angestaut haben). */
const LONG_PAUSE_DAYS = 14;

export async function setCardSwitch(actorId: string, enabled: boolean, reason: string, confirmed: boolean): Promise<void> {
  let pausedDays = 0; // volle Tage seit dem Ausschalten, in der Datenbank gerechnet: updated_at und "jetzt" kommen aus derselben Uhr (Backlog 273)
  const clean = stripControl(reason).trim();
  if (clean.length < 3 || clean.length > 200) throw new DomainError("Bitte gib einen Grund an (3 bis 200 Zeichen).");
  if (!confirmed) throw new DomainError("Bitte bestätige, dass du die Folgen gelesen hast.");
  await db.transaction(async (tx) => {
    const [a] = await tx.select({ role: users.role, isOwner: users.isOwner, bannedAt: users.bannedAt }).from(users).where(eq(users.id, actorId));
    if (!a || a.bannedAt || !isOwner(a)) throw new DomainError("Das darf nur Admin 1.");
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"card-switch"}))`); // die Zeile kann fehlen: Sperre unabhaengig davon
    const [row] = await tx.select({ value: settings.value, updatedAt: settings.updatedAt, ageDays: sql<number>`floor(extract(epoch from now() - ${settings.updatedAt}) / 86400)::int` }).from(settings).where(eq(settings.key, CARD_SWITCH_KEY));
    // Steht in der Einstellung etwas anderes als true/false (von Hand gesetzt), wuerde der Vergleich unten nie treffen: klare Meldung statt "jemand anderes hat geaendert"
    if (row && typeof row.value !== "boolean") throw new DomainError("Die Einstellung hat einen unerwarteten Wert (kein Ja/Nein). Bitte per SQL prüfen und auf true oder false setzen.");
    const current = row?.value === true;
    if (enabled && row) pausedDays = row.ageDays;
    if (current === enabled) throw new DomainError(enabled ? "Die Kartenzahlung ist schon eingeschaltet." : "Die Kartenzahlung ist schon ausgeschaltet.");
    // Compare-and-set (zweite Schicht neben dem Lock): geschrieben wird nur, wenn der Wert seit dem Lesen unveraendert ist (Vergleich auf value; updated_at taugt nicht: Mikrosekunden gehen beim Lesen verloren) bzw. die Zeile noch fehlt
    const written = row
      ? await tx.update(settings).set({ value: enabled, updatedBy: actorId, updatedAt: sql`now()` }).where(and(eq(settings.key, CARD_SWITCH_KEY), sql`${settings.value} = ${JSON.stringify(current)}::jsonb`)).returning({ key: settings.key })
      : await tx.insert(settings).values({ key: CARD_SWITCH_KEY, value: enabled, updatedBy: actorId }).onConflictDoNothing().returning({ key: settings.key });
    if (written.length === 0) throw new DomainError("Der Schalter wurde gerade von jemand anderem geändert. Bitte lade die Seite neu.");
    await audit(
      actorId,
      enabled ? "card_switch.on" : "card_switch.off",
      "setting",
      CARD_SWITCH_KEY,
      { before: { value: current, since: row?.updatedAt ?? null }, after: { value: enabled, reason: clean, reasonSha256: createHash("sha256").update(clean, "utf8").digest("hex") } },
      tx,
    );
  });
  // Mitteilung an den Buchungsstab (Admin 1 und Admin 2, nicht gesperrt), den Akteur ausgenommen: ohne Personendaten, ohne Grund im Klartext. Der Link fuehrt zur Alarmliste (/admin/finanzen, Admin 1 UND Admin 2 lesen sie; /admin/einstellungen waere nur fuer Admin 1 offen). NACH dem Commit und best effort: ein Fehler hier
  // darf den Notschalter nie zurueckrollen (Schalten und Audit sind schon sicher; die Alarmliste zeigt den Zustand ohnehin).
  try {
    await notifyUsers(
      await bookingStaffIds(db),
      enabled
        ? { type: "system.critical", title: "Kartenzahlung eingeschaltet", body: `Die Kartenzahlung wurde eingeschaltet. Fällige Abbuchungen laufen nach.${longPauseNote(pausedDays)}`, url: "/admin/finanzen" }
        : { type: "system.critical", title: "Kartenzahlung ausgeschaltet", body: "Die Kartenzahlung wurde ausgeschaltet (Notabschaltung): neue Bezahlungen sind pausiert.", url: "/admin/finanzen" },
      db,
      actorId,
    );
  } catch (error) {
    console.error("setCardSwitch: Mitteilung an den Buchungsstab fehlgeschlagen", error instanceof Error ? error.name : "Fehler");
  }
  // Mitteilung "Bezahlung ist wieder moeglich, neue Frist" an die betroffenen Spiele: NACH dem Commit, best effort, eigener Fangblock (ein Fehler verhindert das Einschalten nie)
  if (enabled) {
    try {
      await notifyResumedGames(new Date());
    } catch (error) {
      console.error("setCardSwitch: Mitteilung zur neuen Frist fehlgeschlagen", error instanceof Error ? error.name : "Fehler");
    }
  }
}

/** Zusatz im Hinweis an alle nicht gesperrten Admins (Buchungsstab), wenn die Pause lange dauerte ("lange Pause beendet"): offene Spiele und Turniere prüfen. Nichts geht automatisch verloren: Absagen nennen die Pause und erstatten voll. */
function longPauseNote(days: number): string {
  return days >= LONG_PAUSE_DAYS ? ` Lange Pause beendet: Die Pause dauerte ${days} Tage. Bitte offene Spiele und Turniere prüfen; Absagen nennen die Pause und erstatten voll.` : "";
}
