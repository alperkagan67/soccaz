import type { ReactNode } from "react";
import { roundTitle } from "@/lib/tournament";
import { MatchBox, type Stage } from "./BracketView";

// Paket 5b-2c: Turnierbaum im neuen Look (Schalter look_start_enabled). Dieselben Spielkästen wie der bisherige Baum (MatchBox: Ergebnisse, Aktionen, Texte).
// Ab 1024 px: Baum als Gitter über die volle Breite mit Verbindungslinien (die Runden-Abschnitte lösen sich auf, die Spiele sind Gitterkinder). Darunter: eine Runde je Bildschirm zum Wischen (einrastend, volle Breite)
// mit Runden-Navigation. Freilose (Team steht ohne Vorrundenspiel schon in Runde 2) tragen die Kennzeichnung „Freilos“. Reine Darstellung, keine Berechnung der Ergebnisse.
export function BracketLook({ tournamentId, stages, manage, info, spielQuery = "" }: { tournamentId: string; stages: Stage[]; manage: boolean; info?: ReactNode; spielQuery?: string }) {
  const rounds = stages
    .filter((s) => s.stage.startsWith("ko:"))
    .map((s) => ({ ...s, n: Number(s.stage.slice(3)) }))
    .sort((a, b) => b.n - a.n);
  if (rounds.length === 0) return null;
  const size = rounds[0].n;
  const rows = size / 2;
  const erste = new Set(rounds[0].matches.map((m) => m.slot));
  return (
    <div className="lk-baum-look" data-testid="bracket" data-viele={size > 8 ? "" : undefined} style={{ ["--runden" as string]: rounds.length, ["--zeilen" as string]: rows }}>
      {info ? <div className="lk-baum-info">{info}</div> : null}
      {rounds.length > 1 ? (
        <nav aria-label="Runden" className="lk-runden-nav" data-testid="bracket-runden">
          {rounds.map((r) => (
            <a key={r.stage} href={`#runde-${r.n}`} className="lk-pille">{roundTitle(r.n)}</a>
          ))}
        </nav>
      ) : null}
      <div className="lk-baum-spalten" tabIndex={0} role="region" aria-label="Turnierbaum">
        {rounds.map((r, ci) => {
          const span = size / r.n;
          const letzte = ci === rounds.length - 1;
          return (
            <section key={r.stage} id={`runde-${r.n}`} className="lk-baum-runde" aria-label={roundTitle(r.n)}>
              <h3 className="lk-baum-titel" data-testid="bracket-stage" style={{ gridColumn: ci + 1, gridRow: 1 }}>{roundTitle(r.n)}</h3>
              <div className="lk-baum-spiele">
                {r.matches.map((m) => {
                  // Freilos: in Runde 2 hat die Seite keinen Vorgänger in Runde 1 (das Team ist ohne Spiel weiter)
                  const frei = ci === 1 ? { a: Boolean(m.teamA) && !erste.has(m.slot * 2), b: Boolean(m.teamB) && !erste.has(m.slot * 2 + 1) } : undefined;
                  return (
                    <div key={m.id} className="lk-baum-spiel" style={{ gridColumn: ci + 1, gridRow: `${m.slot * span + 2} / span ${span}` }}>
                      {ci > 0 ? <span className="lk-verb lk-verb-links" aria-hidden /> : null}
                      {!letzte ? <span className="lk-verb lk-verb-rechts" aria-hidden /> : null}
                      {!letzte && m.slot % 2 === 0 ? <span className="lk-verb lk-verb-senkrecht" aria-hidden /> : null}
                      <MatchBox m={m} tournamentId={tournamentId} manage={manage} spielQuery={spielQuery} freilos={frei && (frei.a || frei.b) ? frei : undefined} titel />
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
