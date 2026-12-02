"use client";

import { createRequestAction } from "@/server/actions";
import { CITIES } from "@/lib/validation";
import { STRENGTH_LABELS } from "@/lib/labels";
import { FieldError, SubmitButton } from "@/components/FormBits";
import { ZeitHinweis } from "@/components/ZeitHinweis";
import { useFormAction } from "@/components/useFormAction";
import { ZP } from "@/lib/zahlungspflicht-texte";

type TeamOption = { id: string; name: string; city: string; strength: number };

export function RequestForm({ teams, min, target, aus = false }: { teams: TeamOption[]; min: string; target?: { id: string; name: string; city: string; strength: number }; aus?: boolean }) {
  const { state, pending, onSubmit, formAction } = useFormAction(createRequestAction);
  const fe = state?.fieldErrors ?? {};
  const ownTeams = target ? teams.filter((t) => t.id !== target.id) : teams;

  return (
    <form action={formAction} onSubmit={onSubmit} className="card space-y-4">
      {target && (
        <>
          <input type="hidden" name="targetTeamId" value={target.id} />
          <p className="rounded-lg bg-accent-soft p-3 text-sm text-accent-fg" data-testid="challenge-banner">
            Du forderst <strong>{target.name}</strong> heraus. Nur dieses Team kann die Herausforderung annehmen.
          </p>
        </>
      )}
      <div>
        <label className="label" htmlFor="teamId">Team</label>
        <select id="teamId" name="teamId" required className="field">
          {ownTeams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <FieldError message={fe.teamId} />
      </div>

      <div>
        <label className="label" htmlFor="startsAt">Anstoß (deutsche Zeit)</label>
        <input id="startsAt" name="startsAt" type="datetime-local" required min={min} step={900} className="field" />
        <p className="mt-1 text-xs text-muted">Mindestens 24 Stunden im Voraus.</p>
        <FieldError message={fe.startsAt} />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label" htmlFor="durationMin">Dauer</label>
          <select id="durationMin" name="durationMin" defaultValue="60" className="field">
            <option value="60">60 Min</option>
            <option value="90">90 Min</option>
          </select>
          <FieldError message={fe.durationMin} />
        </div>
        <div>
          <label className="label" htmlFor="city">Stadt</label>
          <select id="city" name="city" defaultValue={target?.city ?? teams[0]?.city} className="field">
            {CITIES.map((c) => <option key={c}>{c}</option>)}
          </select>
          <FieldError message={fe.city} />
        </div>
      </div>
      <ZeitHinweis startsAtId="startsAt" stadtId="city" dauerId="durationMin" danach={target ? "Herausfordern" : "Spielsuche erstellen"} />

      <div>
        <label className="label" htmlFor="strength">Gesuchte Spielstärke des Gegners</label>
        <select id="strength" name="strength" defaultValue={String(target?.strength ?? teams[0]?.strength ?? 3)} className="field">
          {Object.entries(STRENGTH_LABELS).map(([v, l]) => <option key={v} value={v}>{v} – {l}</option>)}
        </select>
      </div>

      {!target && (
        <div>
          <label className="label" htmlFor="repeatWeeks">Wiederholen</label>
          <select id="repeatWeeks" name="repeatWeeks" defaultValue="1" className="field">
            <option value="1">Nur dieses Spiel</option>
            <option value="2">2 Wochen hintereinander</option>
            <option value="3">3 Wochen hintereinander</option>
            <option value="4">4 Wochen hintereinander</option>
          </select>
          <p className="mt-1 text-xs text-muted">Legt für dieselbe Uhrzeit in den Folgewochen weitere Spielsuchen an.</p>
        </div>
      )}
      {!target && (
        <div>
          <label className="label" htmlFor="visibility">Sichtbarkeit</label>
          <select id="visibility" name="visibility" defaultValue="public" className="field">
            <option value="public">Öffentlich (in der Liste)</option>
            <option value="private">Privat (nur über Link)</option>
          </select>
        </div>
      )}
      {target && <input type="hidden" name="visibility" value="private" />}

      <div>
        <label className="label" htmlFor="note">Hinweis (optional)</label>
        <textarea id="note" name="note" rows={2} maxLength={200} className="field" placeholder="z. B. Halle, besondere Wünsche" />
        <FieldError message={fe.note} />
      </div>

      <SubmitButton pending={pending}>{target ? "Herausfordern" : "Spielsuche erstellen"}</SubmitButton>
      {!aus && <p className="text-xs text-muted" data-testid="organizer-hint">{ZP.hintOrganizer}</p>}
      {state?.error && !Object.keys(fe).length && <p className="error" role="alert">{state.error}</p>}
    </form>
  );
}
