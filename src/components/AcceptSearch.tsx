"use client";

import { useState, useTransition } from "react";
import { translator, type Locale } from "@/lib/i18n";
import { acceptSearchAction } from "@/server/matchmaking-actions";

type Team = { id: string; name: string; elo: number; strength: number };

/** Eine offene Suche mit dem eigenen Team annehmen. Zeigt vorher den Elo-Unterschied und ob die Spielstärke passt. */
export function AcceptSearch({ entryId, teams, opponent, label, quiet = false, locale = "de" }: { entryId: string; teams: Team[]; opponent: { name: string; elo: number; wantMin: number | null; wantMax: number | null }; label?: string; /** quiet: in Listenzeilen (AC-30: genau eine Hauptaktion je Seite) */ quiet?: boolean; /** Sprache der Texte (Standard Deutsch) */ locale?: Locale }) {
  const t = translator(locale);
  const [teamId, setTeamId] = useState(teams[0].id);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const team = teams.find((t) => t.id === teamId)!;
  const diff = team.elo - opponent.elo;
  const fits = (opponent.wantMin === null || team.strength >= opponent.wantMin) && (opponent.wantMax === null || team.strength <= opponent.wantMax);

  return (
    <div className="space-y-2 border-t border-line pt-3">
      <div className="flex flex-wrap items-end gap-2">
        {teams.length > 1 && (
          <div>
            <label className="label" htmlFor={`acc-${entryId}`}>{t("page.matchmaking.accept.team")}</label>
            <select id={`acc-${entryId}`} value={teamId} onChange={(e) => setTeamId(e.target.value)} className="field !w-auto">
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
        )}
        <button
          className={`btn ${quiet ? "btn-ghost" : "btn-primary"} disabled:opacity-60`}
          disabled={pending || !fits}
          onClick={() => {
            if (!window.confirm(t("page.matchmaking.accept.confirm", { name: opponent.name }))) return;
            setError(undefined);
            start(async () => {
              const result = await acceptSearchAction(entryId, teamId); // bei Erfolg Weiterleitung in die Lobby
              if (result?.error) setError(result.error);
            });
          }}
        >
          {pending ? t("page.matchmaking.accept.wait") : (label ?? t("page.matchmaking.accept.button", { name: opponent.name }))}
        </button>
      </div>
      <p className="text-xs text-muted">
        {t("page.matchmaking.accept.elo", { team: team.name, elo: team.elo, diff: diff === 0 ? t("page.matchmaking.accept.equal") : diff > 0 ? t(diff === 1 ? "page.matchmaking.accept.strongerOne" : "page.matchmaking.accept.stronger", { n: diff }) : t(diff === -1 ? "page.matchmaking.accept.weakerOne" : "page.matchmaking.accept.weaker", { n: -diff }) })}
        {!fits && <span className="text-ink"> {t("page.matchmaking.accept.misfit", { team: team.name })}</span>}
      </p>
      {error && (
        <p className="error text-sm" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
