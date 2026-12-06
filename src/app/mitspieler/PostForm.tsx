"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { FieldError, SubmitButton } from "@/components/FormBits";
import { DateField } from "@/components/ui/DateField";
import { useFormAction } from "@/components/useFormAction";
import { CITIES } from "@/lib/validation";
import { profilFuerMitgliederFreigebenAction } from "@/server/account-actions";
import { closePostAction, createPostAction, requestPlayerAction } from "@/server/freeplayers-actions";

/** Hinweis vor dem Eintragen: was die Liste zeigt; bei privatem Profil das Angebot, es für angemeldete Mitglieder freizugeben (Gäste-Sichtbarkeit bleibt eine eigene Wahl mit 18-Bestätigung in den Einstellungen). */
function ProfilHinweis({ profilOeffentlich }: { profilOeffentlich: boolean }) {
  const [pending, start] = useTransition();
  const [frei, setFrei] = useState(false);
  const offen = profilOeffentlich || frei;
  return (
    <div className="space-y-2 text-sm" data-testid="mitspieler-hinweis">
      <p className="text-muted">
        Angemeldete Mitglieder sehen in der Liste deinen Namen, deine Position, die Stadt und deinen Hinweis.{" "}
        {offen ? "Ihr Klick auf deinen Namen führt zu deinem Profil." : "Dein Profil ist privat: dein Name steht ohne Link zu deinem Profil in der Liste."}
      </p>
      {!offen && (
        <button type="button" className="btn btn-ghost !min-h-11 text-sm" disabled={pending} onClick={() => start(async () => void (await profilFuerMitgliederFreigebenAction().then((r) => r?.ok && setFrei(true))))}>
          Profil für angemeldete Mitglieder freigeben
        </button>
      )}
      {frei && !profilOeffentlich && <p className="text-accent-fg" role="status">Dein Profil ist jetzt für angemeldete Mitglieder sichtbar.</p>}
    </div>
  );
}

export function PostForm({ defaultCity, min, profilOeffentlich }: { defaultCity: string | null; min: string; profilOeffentlich: boolean }) {
  const { state, pending, onSubmit, formAction } = useFormAction(createPostAction);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) ref.current?.reset();
  }, [state]);
  return (
    <form ref={ref} action={formAction} onSubmit={onSubmit} className="card space-y-3">
      <h2 className="font-semibold">Ich suche ein Spiel</h2>
      <div className="grid grid-cols-2 gap-3">
        <DateField name="day" label="Tag" min={min} required />
        <div>
          <label className="label" htmlFor="city">Stadt</label>
          <select id="city" name="city" defaultValue={defaultCity ?? CITIES[0]} className="field">
            {CITIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </div>
      </div>
      <div>
        <label className="label" htmlFor="note">Hinweis (optional)</label>
        <input id="note" name="note" maxLength={200} className="field" placeholder="z. B. ab 19 Uhr, spiele im Tor" />
      </div>
      <ProfilHinweis profilOeffentlich={profilOeffentlich} />
      <SubmitButton pending={pending}>Eintragen</SubmitButton>
      {state?.error && <FieldError message={state.error} />}
    </form>
  );
}

export function ClosePostButton({ id }: { id: string }) {
  const [pending, start] = useTransition();
  return (
    <button className="text-xs text-muted underline" disabled={pending} onClick={() => start(async () => void (await closePostAction(id)))}>
      Zurückziehen
    </button>
  );
}

export function RequestPlayerButton({ postId, teams }: { postId: string; teams: { id: string; name: string }[] }) {
  const [pending, start] = useTransition();
  const [teamId, setTeamId] = useState(teams[0]?.id ?? "");
  const [message, setMessage] = useState<string>();
  const [sent, setSent] = useState(false);
  if (sent) return <span className="text-xs text-accent-fg">Anfrage gesendet.</span>;
  return (
    <span className="flex flex-wrap items-center gap-2">
      {teams.length > 1 && (
        <select value={teamId} onChange={(e) => setTeamId(e.target.value)} aria-label="Mit welchem Team?" className="field !min-h-8 !w-auto !py-1 text-xs">
          {teams.map((t) => (
            <option key={t.id} value={t.id}>{t.name}</option>
          ))}
        </select>
      )}
      <button
        className="btn btn-ghost !min-h-8 !px-3 text-xs"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await requestPlayerAction(postId, teamId);
            if (r?.ok) setSent(true);
            else setMessage(r?.error);
          })
        }
      >
        Anfragen
      </button>
      {message && <span className="error text-xs">{message}</span>}
    </span>
  );
}
