"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { parseEuro } from "@/lib/money";
import type { ActionState } from "@/lib/validation";
import { recordExpense, updateBookingJob, type BookingPatch, type BookingStatus } from "./booking";
import { setVenueCommission } from "./commission";
import { parseVatMode } from "@/lib/invoice";
import { manualRefund } from "./finance";
import { listZahlstandUnbekannt, zahlstandErneutAbfragen } from "./payments/state-unknown-admin";
import { adminCancelMatch, retryFailedRefund, writeOffFailedRefund } from "./payments/refund";
import { requirePermission } from "./session";
import { setSetting } from "./settings";
import { DomainError } from "./teams";
import { addPriceRule, createVenue, listVenues, setVenueManager, setVenueVerified, updateVenue } from "./venues";
import { setCardSwitch } from "./payment-switch";
import { assertSpielOffen } from "./turnier-only";
import { revokeVenueAccess, revokeVenueAccessEntry } from "./venue-access";
import { approveVenue, rejectVenue } from "./venue-approval";

type Permission = Parameters<typeof requirePermission>[0];

async function guarded(permission: Permission, path: string, fn: (actorId: string) => Promise<void>): Promise<ActionState> {
  const user = await requirePermission(permission, path);
  try {
    await fn(user.id);
  } catch (error) {
    if (error instanceof DomainError) return { error: error.message };
    throw error;
  }
  revalidatePath(path);
  return { ok: true };
}

/** Bei einer Meldung (z. B. "keine offene Anfrage": schon von jemand anderem entschieden) die Seite neu laden lassen, damit die Zeile verschwindet bzw. den neuen Stand zeigt. */
function refreshOnError(result: ActionState, path: string): ActionState {
  if (result && "error" in result && result.error) revalidatePath(path);
  return result;
}

const text = (fd: FormData, key: string) => String(fd.get(key) ?? "").trim();
const optional = (fd: FormData, key: string) => text(fd, key) || null;
const euro = (fd: FormData, key: string) => parseEuro(text(fd, key));
const date = (fd: FormData, key: string) => {
  const v = text(fd, key);
  return v ? new Date(v) : null;
};

// --- Ausgaben und Erstattungen (Finanzen) ---

export async function recordExpenseAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const cents = euro(fd, "amount");
  if (cents === null) return { error: "Bitte einen Betrag in Euro angeben, z. B. 80,00." };
  const matchId = optional(fd, "matchId");
  return guarded("finance", "/admin/finanzen", (actor) =>
    recordExpense(actor, {
      matchId,
      kind: text(fd, "kind") === "other" ? "other" : "venue",
      amountCents: cents,
      note: optional(fd, "note"),
      receiptUrl: optional(fd, "receiptUrl"),
      paidOn: optional(fd, "paidOn") ?? undefined,
    }).then(() => undefined),
  );
}

export async function manualRefundAction(matchId: string, userId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const cents = euro(fd, "amount");
  if (cents === null) return { error: "Bitte einen Betrag in Euro angeben." };
  const result = await guarded("finance", `/admin/finanzen/spiel/${matchId}`, (actor) => manualRefund(actor, matchId, userId, cents, text(fd, "reason")));
  if (result?.ok) revalidatePath("/admin/finanzen");
  return result;
}

/**
 * Absage eines Spiels mit Abbuchungen durch Admin 1 (012 AC-21): Pflichtgrund, danach Erstattung auf alle Karten (adminCancelMatch prüft Admin 1 und Grund noch einmal).
 * Der Grund geht an die Beteiligten (Anzeige in der Lobby) und ins Protokoll. Für den ConfirmDialog: (matchId, Grund) => Ergebnis.
 */
export async function cancelWithRefundAction(matchId: string, reason: string): Promise<ActionState> {
  await assertSpielOffen(matchId); // TURNIER_ONLY: gesperrter Bereich, wie adminCancelMatchAction (Turnier-Spiele bleiben bedienbar)
  const result = await guarded("finance", `/admin/finanzen/spiel/${matchId}`, (actor) => adminCancelMatch(actor, matchId, typeof reason === "string" ? reason : "").then(() => undefined));
  if (result?.ok) revalidatePath("/admin/finanzen");
  return result;
}

/** Zahlstand ungeklärt: nur beim Anbieter nachfragen (nie abbuchen, erstatten oder abbrechen); nur Admin 1 (Berechtigung "finance" und noch einmal in der Funktion). */
export async function recheckZahlstandAction(matchId: string, _prev: ActionState, _fd: FormData): Promise<ActionState> {
  let ergebnis = "";
  const antwort = await guarded("finance", "/admin/finanzen", async (actor) => {
    ergebnis = await zahlstandErneutAbfragen(actor, matchId);
  });
  if (!ergebnis) return refreshOnError(antwort, "/admin/finanzen");
  // Meldung über die Adresse: der Eintrag (und damit sein Formular) kann verschwunden sein
  const offen = (await listZahlstandUnbekannt()).some((e) => e.matchId === matchId);
  redirect(`/admin/finanzen?abgleich=${ergebnis}${offen ? "&offen=1" : ""}`);
}

/** Backlog 192: fehlgeschlagene Ausnahme-Erstattung neu versuchen (nur Admin 1: Berechtigung "finance" und noch einmal in der Funktion). */
export async function retryRefundAction(matchId: string, refundRowId: string, _prev: ActionState, _fd: FormData): Promise<ActionState> {
  return refreshOnError(await guarded("finance", `/admin/finanzen/spiel/${matchId}`, (actor) => retryFailedRefund(actor, refundRowId)), `/admin/finanzen/spiel/${matchId}`);
}

/** Turnier: fehlgeschlagene Erstattung neu versuchen (nur Admin 1; neuer Idempotenzschlüssel, nie bei Zahlungsstreit; ein zweiter Klick trifft die bedingte Aktualisierung und scheitert). */
export async function retryTournamentRefundAction(tournamentId: string, refundRowId: string, _prev: ActionState, _fd: FormData): Promise<ActionState> {
  return refreshOnError(await guarded("finance", `/admin/finanzen/turnier/${tournamentId}`, (actor) => retryFailedRefund(actor, refundRowId, { tournamentId })), `/admin/finanzen/turnier/${tournamentId}`);
}

/** Turnier: fehlgeschlagene Erstattung mit Pflichtgrund abschließen (nur Buchungsmarkierung, es wird kein Geld bewegt); für den ConfirmDialog: (Turnier, Zeile, Grund) => Ergebnis. */
export async function writeOffTournamentRefundAction(tournamentId: string, refundRowId: string, reason: string): Promise<ActionState> {
  const result = refreshOnError(await guarded("finance", `/admin/finanzen/turnier/${tournamentId}`, (actor) => writeOffFailedRefund(actor, refundRowId, typeof reason === "string" ? reason : "", { tournamentId })), `/admin/finanzen/turnier/${tournamentId}`);
  if (result?.ok) revalidatePath("/admin/finanzen");
  return result;
}

/** Backlog 192: fehlgeschlagene Erstattung bewusst abschreiben (nur Buchungsmarkierung, Pflicht-Grund). */
export async function writeOffRefundAction(matchId: string, refundRowId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const result = refreshOnError(await guarded("finance", `/admin/finanzen/spiel/${matchId}`, (actor) => writeOffFailedRefund(actor, refundRowId, text(fd, "reason"))), `/admin/finanzen/spiel/${matchId}`);
  if (result?.ok) revalidatePath("/admin/finanzen");
  return result;
}

// --- Buchungen und Hallen (Hallen-Buchung) ---

export async function updateBookingAction(jobId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const status = text(fd, "status") as BookingStatus;
  const patch: BookingPatch = {
    status: status || undefined,
    venueId: fd.has("venueId") ? optional(fd, "venueId") : undefined,
    note: fd.has("note") ? optional(fd, "note") : undefined,
    proofUrl: fd.has("proofUrl") ? optional(fd, "proofUrl") : undefined,
  };
  return guarded("booking", "/admin/buchungen", (actor) => updateBookingJob(actor, jobId, patch));
}

export async function createVenueAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return guarded("booking", "/admin/hallen", (actor) =>
    createVenue(actor, {
      name: text(fd, "name"),
      city: text(fd, "city"),
      address: optional(fd, "address"),
      contact: optional(fd, "contact"),
      surface: optional(fd, "surface"),
      hasShowers: fd.get("hasShowers") === "on",
      hasParking: fd.get("hasParking") === "on",
      isPartner: fd.get("isPartner") === "on",
    }).then(() => undefined),
  );
}

export async function toggleVenueAction(venueId: string, active: boolean, _prev: ActionState, _fd: FormData): Promise<ActionState> {
  void _fd;
  return guarded("booking", "/admin/hallen", async (actor) => {
    const v = (await listVenues()).find((x) => x.id === venueId);
    if (!v) throw new DomainError("Halle nicht gefunden.");
    await updateVenue(actor, venueId, { name: v.name, city: v.city, address: v.address, contact: v.contact, surface: v.surface, hasShowers: v.hasShowers, hasParking: v.hasParking, isPartner: v.isPartner, active });
  });
}

export async function setVenueManagerAction(venueId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  // Hallenbetreiber zuordnen/entziehen: nur Admin 1 (Vertrag 011 AC-7); Admin 2 sieht die Zuordnung nur
  return guarded("owner", "/admin/hallen", async (actor) => {
    await setVenueManager(actor, venueId, String(fd.get("email") ?? ""), String(fd.get("reason") ?? "")); // Grund ist Pflicht (Eingriffsprotokoll)
  });
}

/** Hallen-Anfrage freischalten (013 v3 AC-31): Admin 1 und Admin 2 (booking); die Funktion prueft das Recht zusaetzlich selbst. Aufruf aus dem Dialog der Anfragen-Liste: nur Waechter + dieselbe Server-Funktion, keine zweite Rechtelogik. */
export async function approveVenueAction(venueId: string): Promise<ActionState> {
  return refreshOnError(await guarded("booking", "/admin/hallen/anfragen", async (actor) => {
    await approveVenue(actor, venueId);
  }), "/admin/hallen/anfragen");
}

/** Hallen-Anfrage ablehnen, Grund Pflicht (3 bis 200 Zeichen; die Pruefung macht rejectVenue). */
export async function rejectVenueAction(venueId: string, reason: string): Promise<ActionState> {
  return refreshOnError(await guarded("booking", "/admin/hallen/anfragen", async (actor) => {
    await rejectVenue(actor, venueId, String(reason ?? ""));
  }), "/admin/hallen/anfragen");
}

/** Zugang einer Halle entziehen bzw. eine offene Einladung zurückziehen: nur Admin 1, Grund Pflicht, wirkt sofort. */
export async function revokeVenueAccessAction(venueId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  return guarded("owner", "/admin/hallen", async (actor) => {
    await revokeVenueAccess(actor, venueId, String(fd.get("reason") ?? ""));
  });
}

/** EINEN Zugang oder eine offene Einladung einer Halle entziehen (mehrere Zugänge je Halle, Vertrag 011 v4): nur Admin 1, Grund Pflicht, wirkt sofort; die übrigen Zugänge bleiben. */
export async function revokeVenueAccessEntryAction(venueId: string, accessId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  return guarded("owner", "/admin/hallen", async (actor) => {
    await revokeVenueAccessEntry(actor, venueId, accessId, String(fd.get("reason") ?? ""));
  });
}

/** Provision und 10er-Bonus einer Halle: nur Admin 1, Pflicht-Begründung (Vertrag 009 M2, AC-5). */
export async function setVenueCommissionAction(venueId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  return guarded("owner", "/admin/hallen", async (actor) => {
    await setVenueCommission(actor, venueId, { percent: fd.get("percent"), bonusEnabled: fd.get("bonus") === "on", reason: String(fd.get("reason") ?? ""), invoiceEmail: String(fd.get("invoiceEmail") ?? "") });
  });
}

/** Rechnungseinstellungen (Vertrag 009 M2): Umsatzsteuer-Schalter OHNE Standardwert und Hinweistext; nur Admin 1. Wortlaut und Satz legt der Steuerberater fest. */
export async function saveInvoiceSettingsAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const mode = parseVatMode(text(fd, "vatMode"));
  if (!mode) return { error: "Bitte den Umsatzsteuer-Schalter wählen (19 % oder Kleinunternehmer)." };
  const note = text(fd, "vatNote").slice(0, 600);
  if (mode === "kleinunternehmer" && note.length < 5) return { error: "Für Kleinunternehmer ist ein Hinweistext auf der Rechnung nötig (Wortlaut vom Steuerberater)." };
  return guarded("owner", "/admin/einstellungen", async (actor) => {
    await setSetting(actor, "vat_mode", mode);
    await setSetting(actor, "vat_note", note);
  });
}

export async function verifyVenueAction(venueId: string, verified: boolean, _prev: ActionState, _fd: FormData): Promise<ActionState> {
  void _fd;
  return guarded("booking", "/admin/hallen", async (actor) => {
    await setVenueVerified(actor, venueId, verified);
  });
}

// --- Preise (Finanzen) ---

export async function addPriceRuleAction(venueId: string | null, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const price = euro(fd, "price");
  const cost = euro(fd, "cost");
  if (price === null || cost === null) return { error: "Preis und Kosten bitte in Euro angeben, z. B. 80,00." };
  return guarded("finance", "/admin/hallen", (actor) => addPriceRule(actor, { venueId, durationMin: Number(text(fd, "duration")), priceCents: price, costCents: cost, validFrom: optional(fd, "validFrom") ?? undefined }).then(() => undefined));
}

// --- Einstellungen (Plattform-Admin) ---

/** Notschalter Kartenzahlung: nur Admin 1 (Waechter owner, die Funktion prueft zusaetzlich is_owner); Grund und Bestaetigung der Folgen Pflicht. */
export async function setCardSwitchAction(enabled: boolean, _prev: ActionState, fd: FormData): Promise<ActionState> {
  return guarded("owner", "/admin/einstellungen", async (actor) => {
    await setCardSwitch(actor, enabled, text(fd, "reason"), fd.get("confirm") === "on");
  });
}

export async function savePlatformSettingsAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const minPaid = Number(text(fd, "minPaid"));
  if (!Number.isInteger(minPaid) || minPaid < 2 || minPaid > 12) return { error: "Die Mindestzahl zahlender Spieler liegt zwischen 2 und 12." };
  return guarded("owner", "/admin/einstellungen", async (actor) => {
    await setSetting(actor, "payments_enabled", fd.get("paymentsEnabled") === "on");
    await setSetting(actor, "min_paid_players", minPaid);
    await setSetting(actor, "emergency_phone", String(fd.get("emergencyPhone") ?? "").trim().slice(0, 40));
  });
}
