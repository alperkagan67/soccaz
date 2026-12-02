"use client";

import { useState } from "react";
import { ActionForm } from "@/components/ActionForm";
import { DateField } from "@/components/ui/DateField";
import { TimeField } from "@/components/ui/TimeField";
import { STRENGTH_LABELS } from "@/lib/labels";
import { MAX_WINDOWS } from "@/lib/matchmaking";
import { CITIES } from "@/lib/validation";
import { joinQueueAction } from "@/server/matchmaking-actions";

export function QueueForm({ teams, minDay }: { teams: { id: string; name: string; city: string }[]; minDay: string }) {
  const [windows, setWindows] = useState(1);
  return (
    <ActionForm action={joinQueueAction} submit="Lobby aufmachen">
      <h2 className="font-semibold">Neue Lobby für dein Team</h2>
      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2">
          <label className="label" htmlFor="q-team">Team</label>
          <select id="q-team" name="teamId" className="field">
            {teams.map((t) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="q-city">Stadt</label>
          <select id="q-city" name="city" defaultValue={teams[0]?.city} className="field">
            {CITIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="q-dur">Dauer</label>
          <select id="q-dur" name="durationMin" defaultValue="60" className="field">
            <option value="60">60 Min</option>
            <option value="90">90 Min</option>
          </select>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label" htmlFor="q-wmin">Gesuchte Stärke des Gegners von</label>
          <select id="q-wmin" name="wantMin" defaultValue="" className="field">
            <option value="">egal</option>
            {Object.entries(STRENGTH_LABELS).map(([v, l]) => (
              <option key={v} value={v}>{v} – {l}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="q-wmax">bis</label>
          <select id="q-wmax" name="wantMax" defaultValue="" className="field">
            <option value="">egal</option>
            {Object.entries(STRENGTH_LABELS).map(([v, l]) => (
              <option key={v} value={v}>{v} – {l}</option>
            ))}
          </select>
        </div>
      </div>
      <div>
        <label className="label" htmlFor="q-note">Hinweis für andere Teams (optional)</label>
        <input id="q-note" name="note" maxLength={200} className="field" placeholder="z. B. Mixed-Team, wir spielen locker, Revanche erwünscht" />
      </div>
      <div className="space-y-1">
        <h3 className="text-sm font-semibold">Zeitfenster für die Terminfindung</h3>
        <p className="text-sm text-muted" data-testid="windows-hint">Ein Zeitfenster ist ein Tag mit einem Zeitraum (von/bis), in dem euer Team spielen kann. Das ist kein Turnier. Wenn ein Team antritt, einigen sich die Captains auf die genaue Uhrzeit in einem dieser Zeitfenster.</p>
      </div>
      {Array.from({ length: MAX_WINDOWS }, (_, k) => k + 1).filter((i) => i <= windows).map((i) => (
        <div key={i} className="grid grid-cols-3 gap-2">
          {/* drei Felder nebeneinander (390 px): der Hinweis zum Zeitfenster steht schon oben (windows-hint), darum hier ohne Hinweiszeile je Feld */}
          <DateField name={`day${i}`} label={i === 1 ? "Zeitfenster 1" : `Zeitfenster ${i} (optional)`} min={minDay} required={i === 1} ohneHinweis />
          <TimeField name={`from${i}`} label="Von" required={i === 1} ohneHinweis />
          <TimeField name={`to${i}`} label="Bis" required={i === 1} ohneHinweis />
        </div>
      ))}
      {windows < MAX_WINDOWS && (
        <button type="button" className="text-sm text-accent-fg underline" onClick={() => setWindows((w) => Math.min(w + 1, MAX_WINDOWS))}>
          + Weiteres Zeitfenster anbieten (falls ihr zu mehreren Zeiten könnt)
        </button>
      )}
    </ActionForm>
  );
}
