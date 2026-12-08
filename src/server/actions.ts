"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { LOCALE_COOKIE, isLocale } from "@/lib/i18n";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { abmelden } from "./abmelden";
import { isOldEnough } from "@/lib/age";
import { entscheideGastProfil } from "@/lib/profil-gast";
import { ActionState, requestSchema, teamSchema, zodToState } from "@/lib/validation";
import { parsePlayerOnboarding, playerWerteAusFormData } from "@/lib/player-onboarding";
import { parseBerlinLocal } from "@/lib/time";
import { audit } from "./audit";
import { requireLoggedIn, requireUser } from "./session";
import { InsufficientFunds } from "./ledger";
import * as lobby from "./lobby";
import { releaseOwnCover, takeOverAndNotify } from "./payments/cover-flow";
import { adminCancelMatch } from "./payments/refund";
import * as results from "./results";
import { NOTIFICATION_TYPES } from "@/lib/notification-types";
import { markAllRead, removePushSubscription, savePrefs, savePushSubscription } from "./notifications";
import { acceptRequest, cancelRequest, createRequest } from "./requests";
import { castMvpVote, markNoShow } from "./stats";
import { createInvite, createTeam, DomainError, joinWithInvite } from "./teams";
import { zuVieleEinladungsVersuche } from "./einladung-limit";
import { DEFAULT_LOCALE, translate } from "@/lib/i18n";
import { safeInternalPath } from "@/lib/safe-path";
import { erlaubtePushAdresse } from "@/lib/push-adresse";
import { assertBereichOffen, assertSpielOffen, bereichGesperrt } from "./turnier-only";
import { getT } from "./locale";
import { waehleHalle } from "./venues";
import { KOMMT_BALD_TEXT } from "@/lib/turnier-only";

/** Sprache aus dem Cookie (wie getLocale, aber ohne `connection()`: die Aktion läuft auch in Tests ohne Request). */
async function gezeigteSprache() {
  const wert = (await cookies()).get(LOCALE_COOKIE)?.value;
  return isLocale(wert) ? wert : DEFAULT_LOCALE;
}

export async function completeOnboardingAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireLoggedIn();
  // Wer schon eingerichtet ist, wird nicht noch einmal eingerichtet: sonst würden Zustimmungs- und Alterszeitpunkt (Nachweis) überschrieben. Die Seite leitet Eingerichtete ohnehin weiter.
  if (user.onboardedAt) redirect(safeInternalPath(formData.get("next")));
  // Die Prüfung steht in EINER reinen Funktion (src/lib/player-onboarding.ts), dieselbe wie in der Oberfläche; die Aktion hat keine eigene Feldprüfung.
  const parsed = parsePlayerOnboarding(playerWerteAusFormData(formData));
  if (!parsed.ok) return { error: Object.values(parsed.errors)[0], fieldErrors: { ...parsed.errors } };

  const birth = new Date(`${parsed.input.birthDate}T00:00:00Z`);
  if (!isOldEnough(birth)) {
    // Mindestalter 16: Konto wird gelöscht, das Geburtsdatum wird nie gespeichert.
    // nur ein noch nicht eingerichtetes Konto: eine zweite, gleichzeitige Absendung darf ein gerade eingerichtetes Konto nicht loeschen
    const removed = await db.delete(users).where(and(eq(users.id, user.id), isNull(users.onboardedAt))).returning({ id: users.id });
    if (removed.length === 0) redirect(parsed.input.next);
    await abmelden("/unter-16");
    return;
  }

  const now = new Date();
  // Neukonten sind standardmäßig privat (Nutzerentscheid 2026-12-04); die Person wählt: nur ich, Mitglieder oder (ab 18) auch Gäste. Die Gäste-Wahl läuft durch dieselben Regeln wie in den Einstellungen; die Selbstauskunft 18+ ist hier erfüllt: "gast" gibt es nur ab 18.
  const sicht = parsed.input.profilSicht;
  const gastWahl = entscheideGastProfil({ vorherGast: false, vorherEntschieden: false, wahl: sicht === "gast" ? "ja" : "nein", profilePublic: sicht !== "privat", ueber18: sicht === "gast", jetzt: now });
  if ("fehler" in gastWahl) throw new Error(gastWahl.fehler); // kann nicht eintreten ("gast" setzt profilePublic und ueber18)
  const updated = await db
    .update(users)
    .set({
      name: parsed.input.name,
      city: parsed.input.city,
      position: parsed.input.position,
      ageConfirmedAt: now,
      termsAcceptedAt: now,
      onboardedAt: now,
      // Profil für Gäste: nur bei ausdrücklicher Wahl ab 18 an (parsePlayerOnboarding entscheidet), sonst aus; die Regeln stehen an EINER Stelle (entscheideGastProfil: nie für Gäste ohne "für Mitglieder sichtbar"); die Wahl-Zeit steht immer (auch unter 18, dort ohne Wahl): kein Hinweis "Profil für Gäste sichtbar machen?" bei Neukonten
      profilePublic: sicht !== "privat",
      rankingsVisible: parsed.input.inRanglisten,
      profileGuestVisible: gastWahl.gast,
      profileGuestDecidedAt: now,
    })
    .where(and(eq(users.id, user.id), isNull(users.onboardedAt))) // nur einmal: bei zwei gleichzeitigen Absendungen gewinnt genau eine, die zweite ueberschreibt nichts
    .returning({ id: users.id });
  // Sprache der gezeigten Zustimmung (Backlog 724b; Englisch ist Lesehilfe, verbindlich bleibt Deutsch)
  if (updated.length > 0) await audit(user.id, "user.onboarded", "user", user.id, { after: { sprache: await gezeigteSprache() } });
  redirect(parsed.input.next);
}

/**
 * Rücksprungziel nach dem Team gründen (z. B. zurück ins Turnier). Nur interne Pfade: beginnt mit "/", aber nicht mit "//",
 * kein Backslash, keine Steuerzeichen. Alles andere ergibt `null` (dann gilt der Standard: die neue Teamseite).
 * Nicht exportiert: Dateien mit "use server" dürfen nur async-Funktionen exportieren.
 */
function internalReturnPath(value: FormDataEntryValue | null): string | null {
  return safeInternalPath(value, null);
}

export async function createTeamAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const next = internalReturnPath(formData.get("next"));
  const user = await requireUser(next ? `/app/teams/neu?next=${encodeURIComponent(next)}` : "/app/teams/neu");
  const parsed = teamSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return zodToState(parsed.error);

  let slug: string;
  try {
    slug = (await createTeam(user.id, parsed.data)).slug;
  } catch (error) {
    if (error instanceof DomainError) return { error: error.message, fieldErrors: { name: error.message } };
    throw error;
  }
  redirect(next ?? `/teams/${slug}`);
}

export async function createInviteAction(teamId: string): Promise<{ token?: string; error?: string }> {
  const user = await requireUser();
  try {
    const { token } = await createInvite(user.id, teamId);
    return { token };
  } catch (error) {
    if (error instanceof DomainError) return { error: error.message };
    throw error;
  }
}

// Signatur (token, vorher, formData): per bind(null, token) eine Server-Aktions-Referenz für useFormAction (Formular sendet auch vor der Hydration nativ POST), nicht als Inline-Closure.
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- useActionState ruft mit (vorher, formData); beide werden hier nicht gebraucht
export async function joinTeamAction(token: string, _prev?: ActionState, _formData?: FormData): Promise<ActionState> {
  const user = await requireUser(`/einladung/${token}`);
  if (zuVieleEinladungsVersuche(user.id)) return { error: translate(DEFAULT_LOCALE, "team.einladung.zuViele") };
  let slug: string;
  try {
    slug = (await joinWithInvite(user.id, token)).teamSlug;
  } catch (error) {
    if (error instanceof DomainError) return { error: error.message };
    throw error;
  }
  redirect(`/teams/${slug}`);
}

export async function createRequestAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await assertBereichOffen(); // TURNIER_ONLY: gesperrter Bereich
  const user = await requireUser("/app/suche/neu");
  const parsed = requestSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return zodToState(parsed.error);

  const startsAt = parseBerlinLocal(parsed.data.startsAt);
  if (!startsAt) return { error: "Ungültiges Datum.", fieldErrors: { startsAt: "Ungültiges Datum." } };

  let id: string;
  try {
    id = (
      await createRequest(user.id, {
        ...parsed.data,
        startsAt,
        durationMin: parsed.data.durationMin as 60 | 90,
      })
    ).id;
  } catch (error) {
    if (error instanceof DomainError) return { error: error.message, fieldErrors: { startsAt: error.message } };
    throw error;
  }
  redirect(`/suche/${id}`);
}

export async function acceptRequestAction(requestId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  await assertBereichOffen(); // TURNIER_ONLY: gesperrter Bereich
  const user = await requireUser(`/suche/${requestId}`);
  const teamId = String(formData.get("teamId") ?? "");
  if (!teamId) return { error: "Bitte wähle dein Team." };
  let matchId: string;
  try {
    matchId = (await acceptRequest(user.id, requestId, teamId)).id;
  } catch (error) {
    if (error instanceof DomainError) return { error: error.message };
    throw error;
  }
  redirect(`/lobby/${matchId}`);
}

export async function cancelRequestAction(requestId: string): Promise<ActionState> {
  await assertBereichOffen(); // TURNIER_ONLY: gesperrter Bereich
  const user = await requireUser(`/suche/${requestId}`);
  try {
    await cancelRequest(user.id, requestId);
  } catch (error) {
    if (error instanceof DomainError) return { error: error.message };
    throw error;
  }
  redirect("/app");
}

// ---------------------------------------------------------------------------------------------
// Lobby
// ---------------------------------------------------------------------------------------------

async function lobbyAction(matchId: string, fn: (userId: string) => Promise<void>): Promise<ActionState> {
  if (await bereichGesperrt()) return { error: KOMMT_BALD_TEXT }; // TURNIER_ONLY: alle Lobby-Aktionen gesperrt (Turnier-Spiele haben keine Lobby)
  const user = await requireUser(`/lobby/${matchId}`);
  try {
    await fn(user.id);
  } catch (error) {
    if (error instanceof InsufficientFunds) return { error: error.message, needsTopupCents: error.neededCents - error.balanceCents };
    if (error instanceof DomainError) return { error: error.message };
    throw error;
  }
  revalidatePath(`/lobby/${matchId}`);
}

export async function joinLobbyAction(matchId: string) {
  return lobbyAction(matchId, (id) => lobby.joinLobby(id, matchId));
}
export async function leaveLobbyAction(matchId: string) {
  return lobbyAction(matchId, (id) => lobby.leaveLobby(id, matchId));
}
export async function setReadyAction(matchId: string, ready: boolean) {
  return lobbyAction(matchId, (id) => lobby.setReady(id, matchId, ready));
}
export async function finalConfirmAction(matchId: string) {
  return lobbyAction(matchId, (id) => lobby.finalConfirm(id, matchId));
}
export async function randomSplitAction(matchId: string, reshuffle: boolean) {
  return lobbyAction(matchId, (id) => lobby.randomSplit(id, matchId, reshuffle));
}
export async function unassignParticipantAction(matchId: string, targetUserId: string) {
  return lobbyAction(matchId, (id) => lobby.unassignParticipant(id, matchId, targetUserId));
}
/** 569: der Spielort ist die gewählte Halle aus der Liste (Kennung), nie ein Freitext; leer oder unbekannt: "Wähle eine Halle." */
export async function setVenueAction(matchId: string, venueId: string) {
  return lobbyAction(matchId, async (id) => {
    const hall = await waehleHalle(venueId, (await getT()).locale);
    return lobby.setVenue(id, matchId, hall.name);
  });
}
export async function joinAsSubstituteAction(matchId: string) {
  return lobbyAction(matchId, (id) => lobby.joinAsSubstitute(id, matchId));
}
export async function assignSubstituteAction(matchId: string, targetUserId: string, teamId: string) {
  return lobbyAction(matchId, (id) => lobby.assignSubstitute(id, matchId, targetUserId, teamId));
}
export async function removeParticipantAction(matchId: string, targetUserId: string) {
  return lobbyAction(matchId, (id) => lobby.removeParticipant(id, matchId, targetUserId));
}
export async function cancelMatchAction(matchId: string, reason: string) {
  await assertSpielOffen(matchId); // TURNIER_ONLY: gesperrter Bereich
  return lobbyAction(matchId, (id) => lobby.cancelMatch(id, matchId, reason));
}
/** Absage eines Spiels mit laufender oder erfolgter Kartenabbuchung (012 M3a): nur Admin 1; erstattet zuerst auf die Karten, sagt dann ab. */
export async function adminCancelMatchAction(matchId: string, reason: string) {
  await assertSpielOffen(matchId); // TURNIER_ONLY: gesperrter Bereich
  return lobbyAction(matchId, async (id) => {
    await adminCancelMatch(id, matchId, reason);
  });
}

// ---------------------------------------------------------------------------------------------
// Spieltag: Ereignisse und Ergebnis
// ---------------------------------------------------------------------------------------------

async function matchAction(matchId: string, fn: (userId: string) => Promise<void>): Promise<ActionState> {
  const user = await requireUser(`/spiele/${matchId}`);
  try {
    await fn(user.id);
  } catch (error) {
    if (error instanceof DomainError) return { error: error.message };
    throw error;
  }
  revalidatePath(`/spiele/${matchId}`);
  revalidatePath(`/lobby/${matchId}`);
}

export async function recordEventAction(matchId: string, input: results.EventInput) {
  await assertSpielOffen(matchId); // TURNIER_ONLY: gesperrter Bereich
  return matchAction(matchId, (id) => results.recordEvent(id, matchId, input));
}
export async function undoLastEventAction(matchId: string) {
  await assertSpielOffen(matchId); // TURNIER_ONLY: gesperrter Bereich
  return matchAction(matchId, (id) => results.undoLastEvent(id, matchId));
}
export async function submitResultAction(matchId: string, home: number, away: number) {
  await assertSpielOffen(matchId); // TURNIER_ONLY: gesperrter Bereich
  return matchAction(matchId, (id) => results.submitResult(id, matchId, home, away));
}
export async function submitScoreAction(matchId: string, goals: results.GoalInput[]) {
  await assertSpielOffen(matchId); // TURNIER_ONLY: gesperrter Bereich
  const state = await matchAction(matchId, (id) => results.submitScore(id, matchId, goals));
  revalidatePath(`/lobby/${matchId}/uebersicht`);
  return state;
}
export async function endMatchAction(matchId: string) {
  await assertSpielOffen(matchId); // TURNIER_ONLY: nur Turnier-Spiele
  return matchAction(matchId, (id) => results.endMatch(id, matchId));
}
export async function confirmResultAction(matchId: string) {
  await assertSpielOffen(matchId); // TURNIER_ONLY: gesperrter Bereich
  const state = await matchAction(matchId, (id) => results.confirmResult(id, matchId));
  revalidatePath(`/lobby/${matchId}/uebersicht`);
  return state;
}
export async function disputeResultAction(matchId: string, reason: string) {
  await assertSpielOffen(matchId); // TURNIER_ONLY: gesperrter Bereich
  return matchAction(matchId, (id) => results.disputeResult(id, matchId, reason));
}
export async function decideResultAction(matchId: string, home: number, away: number, reason: string) {
  await assertSpielOffen(matchId); // TURNIER_ONLY: gesperrter Bereich
  return matchAction(matchId, (id) => results.decideResult(id, matchId, home, away, reason));
}

// ---------------------------------------------------------------------------------------------
// Benachrichtigungen und Einstellungen
// ---------------------------------------------------------------------------------------------

export async function markNotificationsReadAction() {
  const user = await requireUser("/app/benachrichtigungen");
  await markAllRead(user.id);
  revalidatePath("/app/benachrichtigungen");
}

export async function savePrefsAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser("/app/einstellungen");
  const optional = (Object.keys(NOTIFICATION_TYPES) as (keyof typeof NOTIFICATION_TYPES)[]).filter((t) => NOTIFICATION_TYPES[t].optional);
  const disabledTypes = optional.filter((t) => formData.get(`type:${t}`) !== "on");
  await savePrefs(user.id, { push: formData.get("push") === "on", email: formData.get("email") === "on", disabledTypes });
  revalidatePath("/app/einstellungen", "layout");
  return { error: undefined };
}

export async function savePushSubscriptionAction(sub: { endpoint: string; p256dh: string; auth: string }, userAgent: string | null) {
  const user = await requireUser("/app/einstellungen");
  // Die Werte kommen vom Browser: Typen prüfen und nur benannte Felder weitergeben, nie das Objekt selbst.
  const { endpoint, p256dh, auth } = (sub ?? {}) as { endpoint?: unknown; p256dh?: unknown; auth?: unknown };
  if (typeof endpoint !== "string" || typeof p256dh !== "string" || typeof auth !== "string" || !endpoint.startsWith("https://")) return { error: "Ungültiges Push-Abo." };
  if (!erlaubtePushAdresse(endpoint)) return { error: "Dieser Push-Dienst wird nicht unterstützt." };
  if (!(await savePushSubscription(user.id, { endpoint, p256dh, auth, userAgent: typeof userAgent === "string" ? userAgent.slice(0, 200) : null }))) return { error: "Dieses Gerät ist schon mit einem anderen Konto verbunden." };
  revalidatePath("/app/einstellungen", "layout");
  return { error: undefined };
}

export async function removePushSubscriptionAction(endpoint: string) {
  const user = await requireUser("/app/einstellungen");
  await removePushSubscription(user.id, endpoint);
  revalidatePath("/app/einstellungen", "layout");
}

// ---------------------------------------------------------------------------------------------
// Nach dem Spiel: Spieler des Spiels, nicht erschienen
// ---------------------------------------------------------------------------------------------

export async function castMvpVoteAction(matchId: string, candidateId: string): Promise<ActionState> {
  await assertSpielOffen(matchId); // TURNIER_ONLY: gesperrter Bereich
  const user = await requireUser(`/spiele/${matchId}`);
  try {
    await castMvpVote(user.id, matchId, candidateId);
  } catch (error) {
    if (error instanceof DomainError) return { error: error.message };
    throw error;
  }
  revalidatePath(`/spiele/${matchId}`);
}

export async function markNoShowAction(matchId: string, userId: string, value: boolean): Promise<ActionState> {
  await assertSpielOffen(matchId); // TURNIER_ONLY: gesperrter Bereich
  const user = await requireUser(`/spiele/${matchId}`);
  try {
    await markNoShow(user.id, matchId, userId, value);
  } catch (error) {
    if (error instanceof DomainError) return { error: error.message };
    throw error;
  }
  revalidatePath(`/spiele/${matchId}`);
}

// ---------------------------------------------------------------------------------------------
// "Anteil übernehmen" (Vertrag 012, M3c-3b). Der Übernehmer (payerId) ist IMMER der angemeldete Nutzer aus der Sitzung (lobbyAction), nie ein Wert vom Client. Die Einwilligung zum
// Mandatszusatz wird SERVERSEITIG erzwungen (takeOverShare lehnt consent !== true ab); der Client schickt nur das Häkchen, nie den Text. Benachrichtigung erst nach dem Erfolg.
// ---------------------------------------------------------------------------------------------

export async function takeOverShareAction(matchId: string, targetUserId: string, consent: boolean) {
  await assertSpielOffen(matchId); // TURNIER_ONLY: gesperrter Bereich
  return lobbyAction(matchId, async (id) => {
    await takeOverAndNotify(id, matchId, targetUserId, consent === true);
  });
}

/** Zurücknehmen: nur die EIGENE Übernahme der Sitzung; es gibt kein Ziel-Argument vom Client (der Platz kommt aus der Datenbank). */
export async function releaseCoverAction(matchId: string) {
  await assertSpielOffen(matchId); // TURNIER_ONLY: gesperrter Bereich
  return lobbyAction(matchId, async (id) => {
    await releaseOwnCover(id, matchId);
  });
}
