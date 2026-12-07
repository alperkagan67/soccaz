import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { matches, teamMembers } from "@/db/schema";
import { fristText } from "@/lib/frist-text";
import { nextQuarterHourInput, toBerlinInputValue } from "@/lib/time";
import { accessHolders } from "@/server/venue-access-rules";
import { listPublicVenues } from "@/server/venues";
import { PrivateHallPanel, type PrivateHallOption, type PrivateHallZustand } from "./PrivateHallPanel";
import { getT } from "@/server/locale";

type MatchRow = typeof matches.$inferSelect;

/** Welcher Zustand gilt für das Feld? Eine Quelle, getestet in tests/unit/private-hall-zustand.test.ts. */
export function privateHallZustand(m: Pick<MatchRow, "kind" | "status" | "schedulingOpen" | "vetoStatus">): PrivateHallZustand | null {
  if (m.kind !== "private" || m.status !== "lobby") return null;
  if (m.schedulingOpen) return "abgesagt";
  if (m.vetoStatus === "halls") return "angefragt";
  return "steht";
}

/**
 * Feld "Halle und Termin" für den Veranstalter eines Privatspiels (Vertrag 011 AC-16, AC-19). Für alle anderen und für Teamspiele: nichts.
 * Einbindung in die Lobby-Seite: eine Zeile `<PrivateHallSection matchId={match.id} userId={user?.id ?? null} />` (nach dem Merge der Lobby-Pause).
 */
export async function PrivateHallSection({ matchId, userId, fokus = false }: { matchId: string; userId: string | null; fokus?: boolean }) {
  if (!userId) return null;
  const [match] = await db.select().from(matches).where(eq(matches.id, matchId));
  if (!match) return null;
  const zustand = privateHallZustand(match);
  if (!zustand || !userId) return null;
  const [admin] = await db
    .select({ role: teamMembers.role })
    .from(teamMembers)
    .where(and(eq(teamMembers.teamId, match.homeTeamId), eq(teamMembers.userId, userId), eq(teamMembers.role, "admin")));
  if (!admin) return null;
  const mitZugang = new Set((await accessHolders()).keys());
  const hallen: PrivateHallOption[] = (await listPublicVenues()).map((v) => ({ id: v.id, name: v.name, city: v.city, mitZugang: mitZugang.has(v.id) }));
  const aktuell = match.venueId ?? hallen.find((h) => h.name === match.venueText)?.id ?? null; // mit Zugang steht venue_id erst nach der Zusage
  // Fristen des Veranstalters: bis wann die Halle antwortet, bzw. nach der Absage bis wann er neu wählen muss (Anzeige wie Backlog 346)
  const frist = zustand === "angefragt" ? match.vetoTurnDeadline : zustand === "abgesagt" ? match.schedulingDeadline : null;
  return (
    <PrivateHallPanel
      matchId={match.id}
      zustand={zustand}
      halleName={match.venueText ?? ""}
      startsAtInput={toBerlinInputValue(match.startsAt)}
      min={nextQuarterHourInput()}
      hallen={hallen}
      aktuelleHalleId={aktuell}
      frist={frist ? fristText(frist, match.startsAt) : null}
      locale={(await getT()).locale}
      fokus={fokus}
    />
  );
}
