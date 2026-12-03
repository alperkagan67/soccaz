"use client";

import { acceptRequestAction } from "@/server/actions";
import { SubmitButton } from "@/components/FormBits";
import { useFormAction } from "@/components/useFormAction";
import { ZP } from "@/lib/zahlungspflicht-texte";

export function AcceptForm({ requestId, teams, aus = false }: { requestId: string; teams: { id: string; name: string }[]; /** Zahlungen AUS: kein Kartenhinweis */ aus?: boolean }) {
  const { state, pending, onSubmit, formAction } = useFormAction(acceptRequestAction.bind(null, requestId));
  return (
    <form action={formAction} onSubmit={onSubmit} className="card space-y-3">
      <h2 className="font-semibold">Herausforderung annehmen</h2>
      {teams.length > 1 ? (
        <div>
          <label className="label" htmlFor="teamId">Mit welchem Team?</label>
          <select id="teamId" name="teamId" className="field" required>
            {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </div>
      ) : (
        <>
          <input type="hidden" name="teamId" value={teams[0].id} />
          <p className="text-sm text-muted">Dein Team: {teams[0].name}</p>
        </>
      )}
      <SubmitButton pending={pending}>Spiel annehmen</SubmitButton>
      {!aus && <p className="text-xs text-muted" data-testid="accept-hint">{ZP.hintLater}</p>}
      {state?.error && <p className="error" role="alert">{state.error}</p>}
    </form>
  );
}
