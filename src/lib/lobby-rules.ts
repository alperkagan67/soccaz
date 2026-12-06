// Spielregeln der Lobby: 5 gegen 5 plus 1 Ersatz je Team.
export const STARTERS_PER_TEAM = 5;
export const MAX_PER_TEAM = 6; // 5 Startspieler + 1 Ersatz
export const MIN_READY_PER_TEAM = 4; // darunter ist kein 5-gegen-5 sinnvoll, Mindestanzahl gesamt: 8
export const MAX_PENDING_STRANGERS = 4;

// Einspringer (Entscheid t2q): Auto-Beitritt nur in Grenzen, sonst Warteliste wie bisher. Keine IP, kein Fingerprint: gezählt wird je KONTO aus vorhandenen Daten (audit_log, team_members).
export const EINSPRINGER_PRO_TAG = 3; // automatische Beitritte je Konto in 24 Stunden (auch verlassene und entfernte zählen hier mit)
export const EINSPRINGER_AKTIV = 5; // gleichzeitig bestehende Einspringer-Mitgliedschaften je Konto (verlassene und entfernte zählen nicht)
export const EINSPRINGER_MIN_MITGLIEDER = 2; // das Team der Lobby hat mindestens so viele Mitglieder, sonst Warteliste

export const MIN_READY_TOTAL = MIN_READY_PER_TEAM * 2;

/** Ein Spiel ist bestätigt, wenn beide Teams genug bereite Spieler haben. */
export function isConfirmable(readyHome: number, readyAway: number, mindest: number = MIN_READY_PER_TEAM): boolean {
  return readyHome >= mindest && readyAway >= mindest;
}

/** Ersatz ist, wer von außen kam oder nach den ersten fünf Spielern des Teams beigetreten ist. */
export function isSubstituteByRank(rankInTeam: number, fromOutside: boolean): boolean {
  return fromOutside || rankInTeam >= STARTERS_PER_TEAM;
}

export function hasFreeSlot(currentInTeam: number, capacity: number = MAX_PER_TEAM): boolean {
  return currentInTeam < capacity;
}

export const DEFAULT_PRIVATE_PLAYERS = 10;
export const MIN_PRIVATE_PLAYERS = 4;
export const MAX_PRIVATE_PLAYERS = 22;

/** Plätze pro Team: bei Teamspielen 5 plus 1 Ersatz, bei Privatspielen die Hälfte der Spielerzahl. */
export function teamCapacity(match: { kind: string; maxPlayers: number | null }): number {
  return match.kind === "private" ? Math.floor((match.maxPlayers ?? DEFAULT_PRIVATE_PLAYERS) / 2) : MAX_PER_TEAM;
}

/**
 * Mindestzahl bereiter Spieler je Team, damit ein Spiel zustande kommt: höchstens MIN_READY_PER_TEAM, bei kleinen Privatspielen (2 gegen 2, 3 gegen 3)
 * die Plätze je Team. Sonst wäre ein Spiel mit weniger Plätzen als der Mindestzahl nie bestätigbar. EINE Stelle für Server, Anzeige und Meldungen.
 * Turniere nutzen weiter MIN_PLAYERS_PER_TEAM (= MIN_READY_PER_TEAM).
 */
/** Wie viele eines Teams bereit sein müssen: alle, die in der Lobby sind, mindestens die Mindestzahl. Eine Zählweise für alle Anzeigen. */
export const bereitSoll = (inLobby: number, mindest: number): number => Math.max(inLobby, mindest);

export function mindestJeTeam(match: { kind: string; maxPlayers: number | null }): number {
  return Math.min(MIN_READY_PER_TEAM, teamCapacity(match));
}

/** Verbleibende Zeit bis zum Anstoß als lesbarer Text. */
export function countdownText(msLeft: number): string {
  if (msLeft <= 0) return "Anstoß erreicht";
  const minutes = Math.floor(msLeft / 60_000);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const mins = minutes % 60;
  if (days > 0) return `in ${days} ${days === 1 ? "Tag" : "Tagen"} ${hours} Std`;
  if (hours > 0) return `in ${hours} Std ${mins} Min`;
  return `in ${mins} Min`;
}
