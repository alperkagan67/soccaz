"use client";

import { savePrefsAction } from "@/server/actions";
import { NOTIFICATION_TYPES, type NotificationType } from "@/lib/notification-types";
import { SubmitButton } from "@/components/FormBits";
import { useFormAction } from "@/components/useFormAction";

// Gruppen der abschaltbaren Arten. Alles, was hier nicht genannt ist, landet unter "Sonstiges": Eine Art ohne Häkchen würde beim Speichern abgeschaltet.
const GRUPPEN: { titel: string; arten: NotificationType[] }[] = [
  { titel: "Spielsuche und Anfragen", arten: ["request.accepted", "request.challenge", "player.request"] },
  { titel: "Team", arten: ["team.joined", "team.complete"] },
  { titel: "Spiele", arten: ["lobby.joined", "lobby.substitute", "lobby.field", "match.confirmed", "match.reminder", "result.final"] },
];

export function PrefsForm({ push, email, disabledTypes, aus = false, pushDa, submitLabel }: { push: boolean; email: boolean; disabledTypes: string[]; aus?: boolean; pushDa: boolean; submitLabel: string }) {
  const { state, pending, onSubmit, formAction } = useFormAction(savePrefsAction);
  const optional = (Object.keys(NOTIFICATION_TYPES) as NotificationType[]).filter((t) => NOTIFICATION_TYPES[t].optional);
  const gruppen = [
    ...GRUPPEN.map((g) => ({ titel: g.titel, arten: g.arten.filter((t) => optional.includes(t)) })),
    { titel: "Sonstiges", arten: optional.filter((t) => !GRUPPEN.some((g) => g.arten.includes(t))) },
  ].filter((g) => g.arten.length > 0);

  return (
    <form action={formAction} onSubmit={onSubmit} className="card space-y-4">
      <fieldset className="space-y-2">
        <legend className="font-semibold">Kanäle</legend>
        {pushDa ? (
          <label className="flex items-center gap-3"><input type="checkbox" name="push" defaultChecked={push} className="size-5 accent-accent" /> Push-Nachrichten auf meinen Geräten</label>
        ) : (
          // ohne eingerichteten Push kein Häkchen; die gespeicherte Wahl bleibt erhalten
          <input type="hidden" name="push" value={push ? "on" : "off"} />
        )}
        <label className="flex items-center gap-3"><input type="checkbox" name="email" defaultChecked={email} className="size-5 accent-accent" /> E-Mail bei wichtigen Ereignissen</label>
      </fieldset>
      <fieldset className="space-y-2">
        <legend className="font-semibold">Das möchte ich erfahren</legend>
        {gruppen.map((g) => (
          <fieldset key={g.titel} className="space-y-2">
            <legend className="pt-2 text-sm font-semibold">{g.titel}</legend>
            {g.arten.map((t) => (
              <label key={t} className="flex items-center gap-3 text-sm">
                <input type="checkbox" name={`type:${t}`} defaultChecked={!disabledTypes.includes(t)} className="size-5 accent-accent" />
                {NOTIFICATION_TYPES[t].label}
              </label>
            ))}
          </fieldset>
        ))}
        <p className="text-xs text-muted">Wichtige Hinweise zu Absagen und Ergebnissen{aus ? "" : " und Zahlungen"} bekommst du immer.</p>
      </fieldset>
      <SubmitButton pending={pending}>{submitLabel}</SubmitButton>
      {!pending && state && !state.error && <p className="text-sm text-accent-fg" role="status">Gespeichert.</p>}
    </form>
  );
}
