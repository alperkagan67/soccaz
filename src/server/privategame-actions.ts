"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionState } from "@/lib/validation";
import { parseBerlinLocal } from "@/lib/time";
import { aenderePrivatspiel } from "./privategame-aendern";
import { INVITE_FORBIDDEN, acceptPrivateInvite, createPrivateGame, isUuid, parseRentFuerSchalter, privatspielTeamWaehlen, regenerateGameInvite, revokeGameInvite } from "./privategame";
import { getT } from "./locale";
import { waehleHalle } from "./venues";
import { zahlungenAus } from "./zahlungen-aus";
import { requireUser } from "./session";
import { zuVieleEinladungsVersuche } from "./einladung-limit";
import { DEFAULT_LOCALE, translate } from "@/lib/i18n";
import { DomainError } from "./teams";
import { assertBereichOffen } from "./turnier-only";

const str = (f: FormData, key: string) => String(f.get(key) ?? "").trim();

export async function createPrivateGameAction(_prev: ActionState, f: FormData): Promise<ActionState> {
  await assertBereichOffen(); // TURNIER_ONLY: gesperrter Bereich
  const user = await requireUser("/app/privatspiel/neu");
  const startsAt = parseBerlinLocal(str(f, "startsAt"));
  if (!startsAt) return { error: "Bitte gib Datum und Uhrzeit an." };
  let id = "";
  try {
    // Miete ist Pflicht: ausdrücklich ein Betrag oder "kostenlos" (rentMode), nie ein leeres Feld
    // Zahlungen AUS: immer kostenlos, die Formularangabe (auch ein manipulierter Betrag) wird ignoriert; bei AN wie bisher
    const rent = parseRentFuerSchalter(await zahlungenAus(), str(f, "rentMode"), str(f, "rent"));
    const teamId = await privatspielTeamWaehlen(user.id, isUuid(str(f, "teamId")) ? str(f, "teamId") : null); // genau ein Captain-Team: das; mehrere: das gewählte (Formular, PR 3b)
    const { locale } = await getT();
    const hall = await waehleHalle(str(f, "venueId"), locale); // 569: nur eine Halle aus der Liste; ein Freitext-Feld im Formular wird nie gelesen
    const { match } = await createPrivateGame(user.id, {
      teamId,
      city: str(f, "city"),
      venueText: hall.name,
      venueId: hall.id,
      locale,
      startsAt,
      durationMin: Number(str(f, "durationMin")),
      maxPlayers: Number(str(f, "maxPlayers") || 10),
      rentCents: rent,
    });
    id = match.id;
  } catch (error) {
    if (error instanceof DomainError) return /Hallenmiete/.test(error.message) ? { error: error.message, fieldErrors: { rent: error.message } } : { error: error.message };
    throw error;
  }
  redirect(`/lobby/${id}`);
}

async function inviteAction(matchId: string, run: (userId: string) => Promise<unknown>): Promise<ActionState> {
  if (!isUuid(matchId)) return { error: INVITE_FORBIDDEN }; // ungültige ID: dieselbe Meldung wie für Nicht-Berechtigte, kein Datenbankfehler
  const user = await requireUser(`/lobby/${matchId}`);
  try {
    await run(user.id); // die Rechteprüfung (nur der Veranstalter) läuft im Server, nicht in der Oberfläche
  } catch (error) {
    if (error instanceof DomainError) return { error: error.message };
    throw error;
  }
  revalidatePath(`/lobby/${matchId}`);
  return { ok: true };
}

/** Der Veranstalter ändert Halle und/oder Termin seines Privatspiels in einer Aktion (Vertrag 011 AC-16); die Rechteprüfung läuft im Server. */
export async function aenderePrivatspielAction(matchId: string, _prev: ActionState, f: FormData): Promise<ActionState> {
  await assertBereichOffen(); // TURNIER_ONLY: gesperrter Bereich
  if (!isUuid(matchId)) return { error: INVITE_FORBIDDEN };
  const user = await requireUser(`/lobby/${matchId}`);
  const raw = str(f, "startsAt");
  const startsAt = raw ? parseBerlinLocal(raw) : undefined;
  if (raw && !startsAt) return { error: "Bitte gib Datum und Uhrzeit an." };
  const venueId = str(f, "venueId");
  try {
    // 569: eine neue Halle nur aus der Liste; ohne Auswahl bleibt der Ort wie er ist (reiner Terminwechsel auch bei altem Freitext-Ort), ein Freitext-Feld wird nie gelesen
    const { locale } = await getT();
    const hall = venueId ? await waehleHalle(venueId, locale) : null;
    await aenderePrivatspiel(user.id, matchId, { startsAt: startsAt ?? undefined, locale, ...(hall ? { venueId: hall.id } : {}) });
  } catch (error) {
    if (error instanceof DomainError) return { error: error.message };
    throw error;
  }
  revalidatePath(`/lobby/${matchId}`);
  return { ok: true };
}

/** Der Veranstalter zieht den Einladungslink zurück. */
export async function revokeGameInviteAction(matchId: string): Promise<ActionState> {
  await assertBereichOffen(); // TURNIER_ONLY: gesperrter Bereich
  return inviteAction(matchId, (uid) => revokeGameInvite(uid, matchId));
}

/** Der Veranstalter erzeugt einen neuen Einladungslink; der alte wird ungültig. */
export async function regenerateGameInviteAction(matchId: string): Promise<ActionState> {
  await assertBereichOffen(); // TURNIER_ONLY: gesperrter Bereich
  return inviteAction(matchId, (uid) => regenerateGameInvite(uid, matchId));
}

/** Der Captain des Gegners nimmt ein Privatspiel mit seinem Team an (Team-Pflicht). Die Prüfung (Captain, vollständiges Team, gültiger Link) läuft im Server. */
export async function acceptPrivateInviteAction(token: string, _prev: ActionState, f: FormData): Promise<ActionState> {
  await assertBereichOffen(); // TURNIER_ONLY: gesperrter Bereich
  const user = await requireUser(`/spiel/${token}`);
  if (zuVieleEinladungsVersuche(user.id)) return { error: translate(DEFAULT_LOCALE, "team.einladung.zuViele") };
  let id = "";
  try {
    id = (await acceptPrivateInvite(user.id, token, str(f, "teamId"))).matchId;
  } catch (error) {
    if (error instanceof DomainError) return { error: error.message };
    throw error;
  }
  redirect(`/lobby/${id}`);
}
