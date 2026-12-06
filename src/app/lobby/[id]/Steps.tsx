import { ZP } from "@/lib/zahlungspflicht-texte";
/** Die drei Schritte eines Spiels: 1 Uhrzeit, 2 Halle, 3 Bezahlen. Darunter getrennt, was jedes Team (der Captain) entschieden hat. */
export type StepDecision = { teamId: string; teamName: string; text: string; done: boolean; active?: boolean };

const STEPS = ["Uhrzeit", "Halle", "Bezahlen"];
const STEPS_AUS = ["Uhrzeit", "Halle", ZP.tournamentReadyFree]; // Zahlungen AUS: kein Bezahl-Text

export function Steps({ current, decisions, title, aus = false, halleOffen = false, ortFeld = false, captainsOffen = false }: { current: 1 | 2 | 3 | 4; decisions: StepDecision[]; title: string; aus?: boolean; halleOffen?: boolean; ortFeld?: boolean; captainsOffen?: boolean }) {
  // Backlog 569: „Bestätigt“ (Phase 4) heißt nur: genug Spieler bereit. Solange nicht beide Captains bestätigt haben, ist „Bezahlen“ nicht erledigt (data-step bleibt die Phase des Spiels).
  const cur = current === 4 && captainsOffen ? 3 : current;
  // Backlog 542: der aktuelle Schritt liegt nie hinter einem offenen. Ist nach der Uhrzeit noch keine Halle gewählt, ist „Halle“ dran; data-step bleibt die Phase des Spiels.
  const halleNachholen = halleOffen && cur > 2;
  return (
    <section className="card space-y-3" aria-label="Ablauf" data-testid="steps" data-step={current}>
      <ol className="grid grid-cols-3 gap-2 text-center text-sm">
        {(aus ? STEPS_AUS : STEPS).map((label, i) => {
          const n = i + 1;
          // Phase 4 (bestätigt) hat den dritten Schritt erledigt, auch ohne Halle; in Phase 3 ist er noch offen
          const state = halleNachholen ? (n === 1 ? "done" : n === 2 ? "current" : cur > n ? "done" : "todo") : cur > n ? "done" : cur === n ? "current" : "todo";
          const inhalt = (
            <span>
              <span className="mr-1" aria-hidden={state === "done" || undefined}>{state === "done" ? "✓" : n}</span>
              {label}
              {/* Backlog 544: den Zustand nicht nur über Farbe und Haken zeigen; den aktuellen Schritt sagt aria-current */}
              {state !== "current" && <span className="sr-only">{state === "done" ? " (erledigt)" : " (offen)"}</span>}
            </span>
          );
          return (
            <li key={label} data-state={state} aria-current={state === "current" ? "step" : undefined} className={`rounded-lg border px-2 py-2 ${state === "current" ? "border-accent bg-accent-soft font-semibold text-accent-fg" : state === "done" ? "border-accent/40 text-accent-fg" : "border-line text-muted"}`}>
              {halleNachholen && n === 2 ? (
                <a href={ortFeld ? "#venue" : "#spielort"} className="-my-2 flex min-h-11 items-center justify-center underline">
                  {inhalt}
                  <span className="sr-only">, zum Spielort</span>
                </a>
              ) : (
                inhalt
              )}
            </li>
          );
        })}
      </ol>
      {decisions.length > 0 && (
        <div>
          <p className="mb-2 text-sm text-muted">{title}</p>
          <div className="grid gap-x-4 divide-y divide-line sm:grid-cols-2 sm:divide-y-0">
            {decisions.map((d) => (
              <div key={d.teamId} className={`py-2 text-sm ${d.active ? "border-l-4 border-ink pl-3" : ""}`} data-testid="team-decision" data-done={d.done}>
                <p className="font-semibold">{d.teamName}</p>
                <p className={d.done ? "text-accent-fg" : "text-muted"}>
                  {d.done ? "✓ " : "○ "}
                  {d.text}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
