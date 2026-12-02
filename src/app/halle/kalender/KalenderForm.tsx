"use client";

// Öffnungszeiten je Wochentag und neue Sperrzeit (Vertrag 011 AC-12). Bestehende Bausteine: Form (Fehler am Feld, Eingaben bleiben), Field. Der Server prüft alles noch einmal.
import { Field, FIELD_CONTROL } from "@/components/ui/Field";
import { Form } from "@/components/ui/Form";
import { WOCHENTAGE } from "@/lib/halle-kalender";
import type { ActionState } from "@/lib/validation";

type Aktion = (prev: ActionState, formData: FormData) => Promise<ActionState>;
export type Tag = { weekday: number; offen: boolean; von: string; bis: string };

export function OeffnungszeitenForm({ action, tage, uid }: { action: Aktion; tage: Tag[]; uid: string }) {
  return (
    <Form action={action} submitLabel="Öffnungszeiten speichern" keepOnSuccess successText="Gespeichert.">
      <div className="space-y-3">
        {tage.map((t) => (
          <fieldset key={t.weekday} className="space-y-2 rounded-[10px] border border-line p-3" data-testid={`tag-${t.weekday}`}>
            <legend className="sr-only">{WOCHENTAGE[t.weekday - 1]}</legend>
            <label className="flex min-h-[var(--tap)] cursor-pointer items-center gap-3">
              <input type="checkbox" name={`open-${t.weekday}`} defaultChecked={t.offen} id={`open-${uid}-${t.weekday}`} className="h-5 w-5" />
              <span className="text-base font-semibold">{WOCHENTAGE[t.weekday - 1]} geöffnet</span>
            </label>
            <div className="grid grid-cols-2 gap-3">
              <Field name={`von-${t.weekday}`} label="Von">
                <input id={`von-${uid}-${t.weekday}`} type="time" step={900} defaultValue={t.von} className={FIELD_CONTROL} />
              </Field>
              <Field name={`bis-${t.weekday}`} label="Bis">
                <input id={`bis-${uid}-${t.weekday}`} type="time" step={900} defaultValue={t.bis} className={FIELD_CONTROL} />
              </Field>
            </div>
          </fieldset>
        ))}
      </div>
    </Form>
  );
}

export function SperrzeitForm({ action, uid }: { action: Aktion; uid: string }) {
  return (
    <Form action={action} submitLabel="Sperrzeit eintragen" successText="Eingetragen.">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field name="von" label="Von">
          <input id={`sperre-von-${uid}`} type="datetime-local" step={900} className={FIELD_CONTROL} />
        </Field>
        <Field name="bis" label="Bis">
          <input id={`sperre-bis-${uid}`} type="datetime-local" step={900} className={FIELD_CONTROL} />
        </Field>
      </div>
    </Form>
  );
}

