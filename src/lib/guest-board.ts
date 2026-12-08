import type { BoardEntry, BoardPlayer } from "@/server/board";
import { initialsOf } from "@/lib/guest-roster";
import { maskiereGruppe, type FeldBetrachter } from "@/lib/profil-felder";

/**
 * Offene Lobbys, Suchen und laufende Spiele für Gäste (nicht angemeldet), Vertrag 013 Sichtbarkeitsmatrix und Vertrag 012 AC-12: nur Zahlen und
 * Initialen, KEIN Status je Person. Der Server ersetzt die Kader VOR dem Rendern, damit weder Namen noch Spieler-IDs, Positionen, Elo noch die
 * Ampel je Person im HTML oder in den RSC-Props des Browsers landen.
 */
// Gäste-Freigabe (Nutzerentscheid C): wer sein Profil für Gäste freigegeben hat, steht auch hier mit Namen (Kennung nötig für den Link); alle anderen nur Initialen
const guestPlayers = (players: BoardPlayer[], mitFreigabe: boolean): BoardPlayer[] =>
  players.map((p, i) => (mitFreigabe && p.gastSichtbar ? { userId: p.userId, name: p.name, light: null, isSubstitute: false, isPro: false, profilOffen: false, felderSichtbar: false, gastSichtbar: true } : { userId: `g${i}`, name: initialsOf(p.name), light: null, isSubstitute: false, isPro: false, profilOffen: false, felderSichtbar: false, gastSichtbar: false }));

/** Angemeldete: Namen ja, aber Position, Wertung, Profi-Kennzeichen und Link privater Profile nur für die eigene Gruppe (jede Seite eines Spiels, jeder Kader), den Inhaber und Plattform-Admins. */
export function boardFuerAngemeldete(entries: BoardEntry[], viewer: FeldBetrachter): BoardEntry[] {
  return entries.map((e) =>
    e.kind === "search"
      ? { ...e, roster: maskiereGruppe(e.roster, viewer) }
      : { ...e, homePlayers: maskiereGruppe(e.homePlayers, viewer), awayPlayers: maskiereGruppe(e.awayPlayers, viewer) },
  );
}

/** `mitFreigabe` false (reiner Hallenbetreiber): nie Namen, auch nicht bei Gäste-Freigabe. */
export function guestBoardEntries(entries: BoardEntry[], mitFreigabe = true): BoardEntry[] {
  return entries.map((e) =>
    e.kind === "search"
      ? { ...e, roster: e.roster.map((p, i) => (mitFreigabe && p.gastSichtbar ? { userId: p.userId, name: p.name, position: null, elo: null, isAdmin: false, profilOffen: false, felderSichtbar: false, gastSichtbar: true } : { userId: `g${i}`, name: initialsOf(p.name), position: null, elo: null, isAdmin: false, profilOffen: false, felderSichtbar: false, gastSichtbar: false })) }
      : { ...e, homePlayers: guestPlayers(e.homePlayers, mitFreigabe), awayPlayers: guestPlayers(e.awayPlayers, mitFreigabe) },
  );
}
