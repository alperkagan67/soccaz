"use client";

import { useState } from "react";
import { ActionForm } from "@/components/ActionForm";
import { DateField } from "@/components/ui/DateField";
import { TimeField } from "@/components/ui/TimeField";
import { translator, type Locale } from "@/lib/i18n";
import { staerkeLabel } from "@/lib/staerke-text";
import { MAX_WINDOWS } from "@/lib/matchmaking";
import { stadtLabel } from "@/lib/stadt-text";
import { CITIES } from "@/lib/validation";
import { joinQueueAction } from "@/server/matchmaking-actions";

export function QueueForm({ teams, minDay, locale }: { teams: { id: string; name: string; city: string }[]; minDay: string; locale: Locale }) {
  const t = translator(locale);
  const [windows, setWindows] = useState(1);
  return (
    <ActionForm action={joinQueueAction} submit={t("page.matchmaking.title")} pendingText={t("page.matchmaking.accept.wait")} successText={t("page.matchmaking.form.saved")}>
      <h2 className="font-semibold">{t("page.matchmaking.form.heading")}</h2>
      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2">
          <label className="label" htmlFor="q-team">{t("page.matchmaking.form.team")}</label>
          <select id="q-team" name="teamId" className="field">
            {teams.map((tm) => (
              <option key={tm.id} value={tm.id}>{tm.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="q-city">{t("page.matchmaking.city")}</label>
          <select id="q-city" name="city" defaultValue={teams[0]?.city} className="field">
            {CITIES.map((c) => (
              <option key={c} value={c}>{stadtLabel(t, c)}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="q-dur">{t("page.matchmaking.duration")}</label>
          <select id="q-dur" name="durationMin" defaultValue="60" className="field">
            <option value="60">{t("page.matchmaking.min", { n: 60 })}</option>
            <option value="90">{t("page.matchmaking.min", { n: 90 })}</option>
          </select>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label" htmlFor="q-wmin">{t("page.matchmaking.form.wantFrom")}</label>
          <select id="q-wmin" name="wantMin" defaultValue="" className="field">
            <option value="">{t("page.matchmaking.form.any")}</option>
            {[1, 2, 3, 4, 5].map((v) => (
              <option key={v} value={v}>{v} – {staerkeLabel(t, v)}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="q-wmax">{t("page.matchmaking.form.wantTo")}</label>
          <select id="q-wmax" name="wantMax" defaultValue="" className="field">
            <option value="">{t("page.matchmaking.form.any")}</option>
            {[1, 2, 3, 4, 5].map((v) => (
              <option key={v} value={v}>{v} – {staerkeLabel(t, v)}</option>
            ))}
          </select>
        </div>
      </div>
      <div>
        <label className="label" htmlFor="q-note">{t("page.matchmaking.form.note")}</label>
        <input id="q-note" name="note" maxLength={200} className="field" placeholder={t("page.matchmaking.form.notePlaceholder")} />
      </div>
      <div className="space-y-1">
        <h3 className="text-sm font-semibold">{t("page.matchmaking.form.windowsTitle")}</h3>
        <p className="text-sm text-muted" data-testid="windows-hint">{t("page.matchmaking.form.windowsHint")}</p>
      </div>
      {Array.from({ length: MAX_WINDOWS }, (_, k) => k + 1).filter((i) => i <= windows).map((i) => (
        <div key={i} className="grid grid-cols-2 gap-2">
          {/* Datum eigene Zeile (auf 360/390 px war das Datumsfeld in einer Dreierreihe abgeschnitten), Von und Bis darunter; der Hinweis zum Zeitfenster steht schon oben (windows-hint) */}
          <div className="col-span-2">
            <DateField name={`day${i}`} label={i === 1 ? t("page.matchmaking.form.window1") : t("page.matchmaking.form.windowN", { n: i })} min={minDay} required={i === 1} ohneHinweis locale={locale} />
          </div>
          <TimeField name={`from${i}`} label={t("page.matchmaking.form.from")} required={i === 1} ohneHinweis locale={locale} />
          <TimeField name={`to${i}`} label={t("page.matchmaking.form.to")} required={i === 1} ohneHinweis locale={locale} />
        </div>
      ))}
      {windows < MAX_WINDOWS && (
        <button type="button" className="inline-flex min-h-11 items-center text-sm text-accent-fg underline" onClick={() => setWindows((w) => Math.min(w + 1, MAX_WINDOWS))}>
          {t("page.matchmaking.form.addWindow")}
        </button>
      )}
    </ActionForm>
  );
}
