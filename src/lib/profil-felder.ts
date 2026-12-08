// Profilsicht: Ein Fremder sieht nie mehr als das Profil selbst zeigt. EINE reine Regel für alle Listen (Team, Lobby, Suche, Board):
// Position, Wertung, Profi-Kennzeichen und Profil-Link nur, wenn das Profil offen ist, der Betrachter der Inhaber ist, Plattform-Admin ist oder zur selben Gruppe
// (Team, Spiel) gehört; sonst bleibt nur der Name (Entscheid 04.12.). Die Maske läuft auf dem Server, nie erst im Browser.

export type FeldBetrachter = { id: string | null | undefined; plattformAdmin: boolean };

/** Darf dieser Betrachter die Profilfelder dieser Person sehen? `gruppe` = Kennungen der Gruppe, zu der Person und Betrachter gehören (Teamkader, Spielteilnehmer). */
export function zeigtFelder(person: { userId: string; profilOffen: boolean }, betrachter: FeldBetrachter, gruppe: readonly string[]): boolean {
  if (person.profilOffen) return true;
  if (!betrachter || typeof betrachter.id !== "string" || betrachter.id === "") return false;
  if (betrachter.plattformAdmin || betrachter.id === person.userId) return true;
  return gruppe.includes(betrachter.id);
}

type Maskierbar = { userId: string; profilOffen: boolean; position?: string | null; elo?: number | null; matches?: number | null; isVerifiedPro?: boolean; isPro?: boolean };

/** Maskiert eine Liste einer Gruppe: wer die Felder nicht sehen darf, behält Kennung und Name, aber keine Position, Wertung, Spielzahl, kein Profi-Kennzeichen. `felderSichtbar` sagt der Seite, ob ein Link erlaubt ist. */
export function maskiereGruppe<T extends Maskierbar>(liste: readonly T[], betrachter: FeldBetrachter, gruppe: readonly string[] = liste.map((p) => p.userId)): (T & { felderSichtbar: boolean })[] {
  return liste.map((p) => {
    if (zeigtFelder(p, betrachter, gruppe)) return { ...p, felderSichtbar: true };
    const m: T & { felderSichtbar: boolean } = { ...p, felderSichtbar: false };
    if ("position" in m) (m as { position: string | null }).position = null;
    if ("elo" in m) (m as { elo: number | null }).elo = null;
    if ("matches" in m) (m as { matches: number | null }).matches = 0;
    if ("isVerifiedPro" in m) (m as { isVerifiedPro: boolean }).isVerifiedPro = false;
    if ("isPro" in m) (m as { isPro: boolean }).isPro = false;
    return m;
  });
}

/**
 * Teilnehmer eines Spiels: die Gruppe ist JE SEITE (Team) die Teilnehmer dieser Seite plus der Kader (`kader[teamId]`); Wartende ohne Team (teamId null) bilden KEINE Gruppe
 * (sie können sich selbst eintragen, das darf keine Felder öffnen). Reihenfolge der Liste bleibt erhalten.
 */
export function maskiereJeSeite<T extends Maskierbar & { teamId: string | null }>(liste: readonly T[], betrachter: FeldBetrachter, kader: Record<string, readonly string[]> = {}): (T & { felderSichtbar: boolean })[] {
  return liste.map((p) => {
    const gruppe = p.teamId === null ? [] : [...liste.filter((q) => q.teamId === p.teamId).map((q) => q.userId), ...(kader[p.teamId] ?? [])];
    return maskiereGruppe([p], betrachter, gruppe)[0];
  });
}
