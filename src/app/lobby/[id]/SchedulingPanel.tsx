"use client";

import { ActionButton } from "@/components/ActionButton";
import { ActionForm } from "@/components/ActionForm";
import { ZeitHinweis } from "@/components/ZeitHinweis";
import { proposeOptionAction, voteOptionAction, withdrawOptionAction } from "@/server/matchmaking-actions";

export type OptionView = { id: string; label: string; proposedBy: "system" | string; proposedByTeamId: string | null; votedTeamIds: string[] };

/** Wie bei FACEIT: Beide Teams wählen aus den Vorschlägen. Stimmen beide für dieselbe Option, steht Termin und Ort. */
export function SchedulingPanel({
  matchId,
  options,
  teams,
  myTeamId,
  deadlineText,
  minStart,
  slots,
  dayText,
  stadt = null,
  durationMin = null,
  main = false,
  mainOptionId = null,
  nachHallenabsage = false,
}: {
  /** Die Terminwahl ist wieder offen, weil keine Halle zugesagt hat (Vertrag 011 AC-15). */
  nachHallenabsage?: boolean;
  /** Option, deren "Dafür stimmen" die Hauptaktion ist (lobbyStand: abstimmen); alle anderen Stimm-Knöpfe sind ruhig. */
  mainOptionId?: string | null;
  /** Hauptaktion der Ansicht (lobbyStand): nur dann ist "Vorschlag machen" orange. */
  main?: boolean;
  matchId: string;
  options: OptionView[];
  teams: { id: string; name: string }[];
  myTeamId: string | null;
  deadlineText: string;
  minStart: string;
  slots: { value: string; label: string }[]; // Uhrzeiten im vereinbarten Fenster; leer = Tag und Uhrzeit frei wählbar
  dayText: string | null;
  /** Stadt des Heimteams und Dauer des Spiels: für den Hinweis, ob zur gewählten Zeit eine Halle frei ist (Vertrag 011 AC-12). */
  stadt?: string | null;
  durationMin?: number | null;
}) {
  const myVote = options.find((o) => myTeamId && o.votedTeamIds.includes(myTeamId))?.id;
  const nameOf = (id: string) => teams.find((t) => t.id === id)?.name ?? "?";
  return (
    <section className="card space-y-3" aria-label="Uhrzeit wählen" data-testid="scheduling">
      <div>
        <h2 className="font-semibold">{slots.length > 0 ? "Uhrzeit wählen" : "Tag und Uhrzeit wählen"}</h2>
        <p className="text-sm text-muted">
          {dayText ? `Gespielt wird ${dayText}. ` : ""}Nur die Captains stimmen ab. Stimmen beide für dieselbe Uhrzeit, steht der Termin. Danach wählt ihr die Halle. Frist: {deadlineText}.
        </p>
      </div>
      {nachHallenabsage && (
        <p className="text-sm font-semibold" role="note" data-testid="scheduling-nach-absage">
          Keine Halle hat zugesagt. Wähle hier mit dem anderen Team einen neuen Termin; danach macht sich dein Team wieder bereit (das „Bereit“ wurde zurückgesetzt).
        </p>
      )}
      {options.length === 0 ? (
        <p className="text-sm text-muted">Noch keine Vorschläge. Mach den ersten.</p>
      ) : (
        <ul className="divide-y divide-line">
          {options.map((o) => (
            <li key={o.id} className={`py-3 text-sm ${myVote === o.id ? "border-l-4 border-accent pl-3" : ""}`} data-testid="option">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  <span className="font-semibold">{o.label}</span>
                  <span className="block text-sm text-muted">{o.proposedBy === "system" ? "Vorschlag aus euren Zeitfenstern" : `Vorschlag von ${o.proposedBy}`}</span>
                </span>
                {myTeamId && (
                  <span className="flex items-center gap-2">
                    {myVote === o.id ? (
                      <span className="text-sm font-semibold text-accent-fg">Deine Wahl</span>
                    ) : (
                      <ActionButton action={voteOptionAction.bind(null, matchId, o.id)} label="Dafür stimmen" className={`btn ${o.id === mainOptionId ? "btn-primary" : "btn-ghost"} text-sm`} />
                    )}
                    {o.proposedByTeamId === myTeamId && <ActionButton action={withdrawOptionAction.bind(null, matchId, o.id)} label="Zurückziehen" className="btn btn-ghost text-sm" />}
                  </span>
                )}
              </div>
              <p className="mt-2 flex flex-wrap gap-2 text-sm">
                {teams.map((t) => (
                  <span key={t.id} className={o.votedTeamIds.includes(t.id) ? "text-accent-fg" : "text-muted"}>
                    {o.votedTeamIds.includes(t.id) ? "✓" : "○"} {nameOf(t.id)}
                  </span>
                ))}
              </p>
            </li>
          ))}
        </ul>
      )}
      {myTeamId && (
        <ActionForm action={proposeOptionAction.bind(null, matchId)} quiet={!main} submit="Vorschlag machen" className="space-y-2 border-t border-line pt-3" successText="Vorschlag gemacht.">
          <h3 className="text-sm font-semibold">Eigener Vorschlag</h3>
          <div>
            {slots.length > 0 ? (
              <>
                <label className="label" htmlFor="opt-start">Anstoß (deutsche Zeit)</label>
                <select id="opt-start" name="startsAt" required className="field" defaultValue="">
                  <option value="" disabled>Uhrzeit wählen</option>
                  {slots.map((s) => (
                    <option key={s.value} value={s.value}>{s.label}</option>
                  ))}
                </select>
              </>
            ) : (
              <>
                <label className="label" htmlFor="opt-start">Anstoß (deutsche Zeit)</label>
                <input id="opt-start" name="startsAt" type="datetime-local" min={minStart} step={900} required className="field" />
              </>
            )}
          </div>
          {stadt && durationMin ? <ZeitHinweis startsAtId="opt-start" stadt={stadt} dauerMin={durationMin} danach="Vorschlag machen" erklaerung={`Die Frist bis ${deadlineText} gilt für eure Einigung, nicht für den Spieltermin: das Spiel kann später stattfinden.`} /> : null}
        </ActionForm>
      )}
    </section>
  );
}
