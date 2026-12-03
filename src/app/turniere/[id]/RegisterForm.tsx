"use client";

import Link from "next/link";
import { useState } from "react";
import { FieldError, SubmitButton } from "@/components/FormBits";
import { useFormAction } from "@/components/useFormAction";
import { registerTeamAction } from "@/server/tournament-actions";
import { ZP } from "@/lib/zahlungspflicht-texte";
import { ZAHLUNGEN_AUS_HINWEIS } from "@/lib/zahlungen-aus";

/** aus = Zahlungen AUS und Turnier ohne Kartenfluss (zeigt den Hinweissatz); noMoney = keine Zahlungstexte (auch bei einem kostenlosen Turnier mit eingeschalteten Zahlungen). */
export function RegisterForm({ tournamentId, teams, mindest, mitspielerWeg = true, aus = false, noMoney = aus, token = null }: { tournamentId: string; teams: { id: string; name: string; slug: string; spieler: number }[]; mindest: number; /** false in der Betriebsart nur Turniere (/mitspieler gesperrt): dann nur der Weg Einladungslink */ mitspielerWeg?: boolean; aus?: boolean; noMoney?: boolean; token?: string | null }) {
  const { state, pending, onSubmit, formAction } = useFormAction(registerTeamAction.bind(null, tournamentId));
  const ersteVolle = (teams.find((t) => t.spieler >= mindest) ?? teams[0]).id; // vorgewählt: das erste Team, das schon anmelden darf (sonst das erste)
  const [gewaehlt, setGewaehlt] = useState(ersteVolle); // fällt auf das erste Team zurück, falls sich die Liste ändert (Props-Wechsel nach dem Neuladen)
  const team = teams.find((t) => t.id === gewaehlt) ?? teams.find((t) => t.id === ersteVolle)!;
  const zuKlein = team.spieler < mindest; // Team-Pflicht: erst ab 4 Spielern; der Server prüft weiter (Rückfall: die Meldung unten)
  return (
    <form action={formAction} onSubmit={onSubmit} className="card space-y-3" data-testid="register-team">
      <h2 className="font-semibold">Als Captain mit deinem Team beitreten</h2>
      {token && <input type="hidden" name="token" value={token} />}
      {teams.length > 1 ? (
        <div>
          <label className="label" htmlFor="teamId">Team</label>
          <select id="teamId" name="teamId" className="field" value={team.id} onChange={(e) => setGewaehlt(e.target.value)}>
            {teams.map((t) => (
              <option key={t.id} value={t.id}>{t.name} ({t.spieler} Spieler)</option>
            ))}
          </select>
        </div>
      ) : (
        <>
          <input type="hidden" name="teamId" value={teams[0].id} />
          <p className="text-sm text-muted">Dein Team: {teams[0].name} ({teams[0].spieler} Spieler)</p>
        </>
      )}
      <p className="text-xs text-muted" data-testid="paymode-info">Du wirst Captain dieses Teams im Turnier. Danach laden die Spieler sich über die Teamfunktion ein.{noMoney ? "" : " Bezahlen kann jeder Spieler für sich, oder du als Captain für das ganze Team oder für einzelne Spieler."}</p>
      {zuKlein ? (
        <div className="card space-y-2" data-testid="team-zu-klein" role="status">
          <p className="font-semibold">Dein Team hat erst {team.spieler} von {mindest} Spielern.</p>
          <p className="text-sm text-muted">Zum Anmelden braucht ein Team mindestens {mindest} Spieler. So kommst du weiter:</p>
          <div className="flex flex-wrap gap-2">
            <Link href={`/teams/${team.slug}`} className="btn btn-primary" data-testid="team-zu-klein-einladen">Einladungslink deines Teams teilen</Link>
            {mitspielerWeg ? <Link href="/mitspieler" className="btn btn-ghost" data-testid="team-zu-klein-mitspieler">Mitspieler finden</Link> : null}
          </div>
          {!mitspielerWeg && <p className="text-sm text-muted" data-testid="team-zu-klein-hinweis">Bitte lade weitere Spieler ein.</p>}
        </div>
      ) : (
        <SubmitButton pending={pending}>Team anmelden</SubmitButton>
      )}
      <p className="text-xs text-muted" data-testid="register-hint">{aus ? ZAHLUNGEN_AUS_HINWEIS : noMoney ? "" : ZP.hintLater}</p>
      {state?.error && <FieldError message={state.error} />}
    </form>
  );
}
