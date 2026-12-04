"use client";

import { ActionForm } from "@/components/ActionForm";
import { setStreamAction } from "@/server/stream-actions";

export function StreamForm({ matchId, current }: { matchId: string; current: string | null }) {
  return (
    <details className="card space-y-2">
      <summary className="flex min-h-11 cursor-pointer flex-col justify-center font-semibold">
        <span>Live-Stream eintragen</span>
        {/* Backlog 431: die zugeklappte Karte sagt, warum auf der Seite noch kein Stream läuft */}
        {!current && <span className="text-sm font-normal text-muted" data-testid="stream-leer">Noch kein Live-Stream. Mit einem Link zu Twitch, YouTube oder Kick läuft er auf dieser Seite.</span>}
      </summary>
      <ActionForm action={setStreamAction.bind(null, matchId)} submit="Speichern" className="mt-2 space-y-2" keepOnSuccess successText="Gespeichert. Leer lassen entfernt den Stream.">
        <label className="label" htmlFor="stream-url">Link zu Twitch, YouTube oder Kick</label>
        <input id="stream-url" name="url" type="url" defaultValue={current ?? ""} className="field" placeholder="https://twitch.tv/dein-kanal" />
      </ActionForm>
      <p className="text-sm text-muted">
        Für OBS: Füge eine Browser-Quelle mit der Adresse dieser Seite plus <code className="text-ink">/overlay/{matchId}</code> hinzu, dann siehst du den Spielstand mit durchsichtigem Hintergrund. Daten als JSON: <code className="text-ink">/api/spiele/{matchId}/live</code>.
      </p>
    </details>
  );
}
