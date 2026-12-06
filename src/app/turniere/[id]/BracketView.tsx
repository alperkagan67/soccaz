import type { ReactNode } from "react";
import Link from "next/link";
import { ActionButton } from "@/components/ActionButton";
import { roundTitle } from "@/lib/tournament";
import { LiveBadge } from "./LiveBadge";
import { forfeitMatchAction } from "@/server/tournament-actions";
import { TIEBREAK_OFFEN_GAST, tieMarke } from "@/lib/tiebreak-regeln";
import { EIGENSPIEL_TEXT } from "@/lib/eigenspiel";
import { TieBreakForm } from "./TieBreakForm";

type Match = {
  id: string;
  slot: number;
  teamA: string | null;
  teamB: string | null;
  nameA: string | null;
  nameB: string | null;
  scoreA: number | null;
  scoreB: number | null;
  shootoutWinner: string | null;
  decidedBy?: "gg" | "9m" | null;
  shootoutA?: number | null;
  shootoutB?: number | null;
  matchId: string | null;
  court?: number | null;
  startIso?: string | null;
  endIso?: string | null;
  pendingShootout: boolean;
  /** Veranstalter/Admin gehört selbst zu einem der beiden Teams: keine Schiedsrichter-Knöpfe (Eigenspiel-Sperre). */
  eigenspiel?: boolean;
};
export type Stage = { stage: string; matches: Match[] };


type Basis = { tournamentId: string; manage: boolean; spielQuery: string };

/** Kasten eines Spiels (beide Teams, Stand, Zusatzzeilen, Aktionen): gleich im Baum und in der Look-Darstellung. */
export function MatchBox({ m, tournamentId, manage, spielQuery, freilos, titel }: Basis & { m: Match; freilos?: { a?: boolean; b?: boolean }; titel?: boolean }) {
  const done = m.scoreA !== null && m.scoreB !== null;
  const winA = done && (m.scoreA! > m.scoreB! || (m.scoreA === m.scoreB && m.shootoutWinner === m.teamA));
  const winB = done && (m.scoreB! > m.scoreA! || (m.scoreA === m.scoreB && m.shootoutWinner === m.teamB));
  const row = (name: string | null, score: number | null, win: boolean, badge?: ReactNode) => (
    <div className={`flex items-center justify-between gap-2 px-3 py-1.5 ${win ? "font-bold text-accent-fg" : ""}`} title={titel && name ? name : undefined}>
      <span className="min-w-0 break-words">{name ?? <span className="text-muted">offen</span>}</span>
      {badge}
      <span className="font-heading tabular-nums">{score ?? ""}</span>
    </div>
  );
  return (
    <div className="w-full rounded-lg border border-line bg-panel text-sm" data-testid="tournament-match">
      {row(m.nameA, m.scoreA, winA, !done && m.teamA && m.teamB && m.startIso && m.endIso ? <LiveBadge startIso={m.startIso} endIso={m.endIso} /> : freilos?.a ? <span className="lk-freilos">Freilos</span> : undefined)}
      <div className="h-px bg-line" />
      {row(m.nameB, m.scoreB, winB, freilos?.b ? <span className="lk-freilos">Freilos</span> : undefined)}
      {tieMarke(m) && (
        <p className="border-t border-line px-3 py-1 text-center text-xs font-semibold" data-testid="tiebreak-marke">{tieMarke(m)}</p>
      )}
      {m.court && m.startIso && (
        <p className="border-t border-line px-3 py-1 text-center text-xs text-muted">Platz {m.court} · {new Date(m.startIso).toLocaleTimeString("de-DE", { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit" })} Uhr</p>
      )}
      {m.matchId && !done && (
        <p className="border-t border-line px-3 py-1 text-center text-xs">
          <Link href={`/spiele/${m.matchId}${spielQuery}`} className="text-accent-fg underline">Zum Spiel</Link>
        </p>
      )}
      {manage && m.eigenspiel && m.teamA && m.teamB && (m.pendingShootout || !done) && (
        <p className="border-t border-line px-3 py-1 text-center text-xs text-muted" data-testid="eigenspiel-bracket">{EIGENSPIEL_TEXT}</p>
      )}
      {m.pendingShootout && manage && !m.eigenspiel && m.teamA && m.teamB && (
        <details className="border-t border-line px-3 py-1 text-xs" data-testid="shootout" open>
          <summary className="flex min-h-11 cursor-pointer items-center font-semibold">Gleichstand: Entscheidung eintragen</summary>
          <div className="pb-2">
            <TieBreakForm tournamentId={tournamentId} tournamentMatchId={m.id} teamA={m.teamA} teamB={m.teamB} nameA={m.nameA ?? "Team A"} nameB={m.nameB ?? "Team B"} score={m.scoreA ?? 0} compact />
          </div>
        </details>
      )}
      {manage && !m.eigenspiel && !done && m.matchId && m.teamA && m.teamB && (
        <details className="border-t border-line px-3 py-1 text-xs" data-testid="forfeit">
          <summary className="flex min-h-11 cursor-pointer items-center text-muted underline">Kampflos werten</summary>
          <div className="flex flex-col gap-1 pb-2">
            <p className="text-muted">Das andere Team tritt nicht an: Das Spiel wird mit 3:0 für das gewählte Team gewertet und endet sofort.</p>
            {[{ id: m.teamA, name: m.nameA }, { id: m.teamB, name: m.nameB }].map((x) => (
              <ActionButton
                key={x.id}
                action={forfeitMatchAction.bind(null, tournamentId, m.id, x.id)}
                label={`${x.name ?? "Team"} gewinnt kampflos (3:0)`}
                confirm={`${x.name ?? "Team"} kampflos mit 3:0 werten? Das Spiel ist damit endgültig entschieden.`}
                className="btn btn-ghost !min-h-11 !px-3 text-xs"
              />
            ))}
          </div>
        </details>
      )}
      {m.pendingShootout && !manage && <p className="border-t border-line px-3 py-1 text-center text-xs text-muted" data-testid="tiebreak-offen">{TIEBREAK_OFFEN_GAST}</p>}
    </div>
  );
}

/**
 * Turnier-Bracket als Baum: Links die erste Runde, rechts das Finale. Die Größe passt sich der Teamzahl an (Freilose stehen
 * schon in der zweiten Runde). Jeder Kasten führt zum Spiel, wo die Captains das Ergebnis melden und bestätigen.
 */
export function BracketView({ tournamentId, stages, manage, info, spielQuery = "" }: { tournamentId: string; stages: Stage[]; manage: boolean; info?: ReactNode; spielQuery?: string }) {
  const rounds = stages
    .filter((s) => s.stage.startsWith("ko:"))
    .map((s) => ({ ...s, n: Number(s.stage.slice(3)) }))
    .sort((a, b) => b.n - a.n);
  if (rounds.length === 0) return null;
  const size = rounds[0].n;
  const rows = size / 2;
  // Spalten schmal genug, dass auf dem Handy (390 px) zwei Runden ohne Wischen passen (2 x 160 + 32 Abstand = 352 px); ab drei Runden wischt man, ein Hinweis zeigt es
  const cols = { gridTemplateColumns: `repeat(${rounds.length}, minmax(160px, 1fr))`, minWidth: `${rounds.length * 160 + (rounds.length - 1) * 32}px` };

  // Bei acht und mehr Plätzen liegt die Anzeige im freien Feld über dem Finale, sonst steht sie darüber
  const infoInGrid = rows >= 4;
  return (
    <div className="overflow-x-auto pb-2" data-testid="bracket">
      {rounds.length > 2 && <p className="mb-2 text-xs text-muted sm:hidden" data-testid="bracket-hint">Nach rechts wischen für die weiteren Runden →</p>}
      {info && !infoInGrid && <div className="mx-auto mb-3 max-w-xs">{info}</div>}
      <div className="grid gap-x-8 pb-2" style={cols}>
        {rounds.map((r) => (
          <h3 key={r.stage} className="text-center text-sm font-semibold" data-testid="bracket-stage">{roundTitle(r.n)}</h3>
        ))}
      </div>
      <div className="grid gap-x-8" style={{ ...cols, gridTemplateRows: `repeat(${rows}, minmax(92px, auto))` }}>
        {info && infoInGrid && (
          <div className="flex items-center py-2" style={{ gridColumn: rounds.length, gridRow: 1 }}>{info}</div>
        )}
        {rounds.flatMap((r, ci) => {
          const span = size / r.n;
          const last = ci === rounds.length - 1;
          return r.matches.map((m) => {
            return (
              <div key={m.id} className="relative flex items-center py-2" style={{ gridColumn: ci + 1, gridRow: `${m.slot * span + 1} / span ${span}` }}>
                {ci > 0 && <span className="absolute -left-4 top-1/2 h-px w-4 bg-line" aria-hidden />}
                {!last && <span className="absolute -right-4 top-1/2 h-px w-4 bg-line" aria-hidden />}
                {!last && m.slot % 2 === 0 && <span className="absolute -right-4 top-1/2 w-px bg-line" style={{ height: "100%" }} aria-hidden />}
                <MatchBox m={m} tournamentId={tournamentId} manage={manage} spielQuery={spielQuery} />
              </div>
            );
          });
        })}
      </div>
    </div>
  );
}
