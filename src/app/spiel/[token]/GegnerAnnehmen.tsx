"use client";

import { SubmitButton } from "@/components/FormBits";
import { useFormAction } from "@/components/useFormAction";
import { acceptPrivateInviteAction } from "@/server/privategame-actions";

/** Der Captain des Gegners wählt sein Team und nimmt das Privatspiel an (Server-Aktion, POST). Die Prüfung (Captain, vollständiges Team) macht der Server. */
export function GegnerAnnehmen({ token, teams, hinweis }: { token: string; teams: { id: string; name: string }[]; hinweis: string }) {
  const { state, pending, onSubmit, formAction } = useFormAction(acceptPrivateInviteAction.bind(null, token));
  return (
    <form action={formAction} onSubmit={onSubmit} className="space-y-3 text-left" data-testid="gegner-annehmen">
      <label className="label" htmlFor="teamId">Dein Team</label>
      <select id="teamId" name="teamId" className="field" defaultValue={teams.length === 1 ? teams[0].id : ""} required>
        {teams.length !== 1 && <option value="" disabled>Team wählen</option>}
        {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
      </select>
      <p className="text-sm text-muted">{hinweis}</p>
      <SubmitButton pending={pending}>Spiel annehmen</SubmitButton>
      {state?.error && <p className="error" role="alert">{state.error}</p>}
    </form>
  );
}
