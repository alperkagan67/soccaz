"use client";

// Mitarbeiter einladen (Vertrag 011 v4, AC-18): ein Feld, ein Knopf. Bestehende Bausteine: Form (Fehler am Feld, Eingaben bleiben), Field. Der Server prüft alles noch einmal.
import { Field, FIELD_CONTROL } from "@/components/ui/Field";
import { Form } from "@/components/ui/Form";
import type { ActionState } from "@/lib/validation";

export function EinladenForm({ action, uid }: { action: (prev: ActionState, formData: FormData) => Promise<ActionState>; uid: string }) {
  return (
    <Form action={action} submitLabel="Einladen" successText="Eingeladen. Die Person meldet sich mit Google an und hat danach Zugang.">
      <Field name="email" label="Google-E-Mail-Adresse des Mitarbeiters" required hint="Die Adresse muss zum Google-Konto der Person gehören.">
        <input id={`mitarbeiter-email-${uid}`} type="email" autoComplete="off" inputMode="email" maxLength={254} className={FIELD_CONTROL} />
      </Field>
    </Form>
  );
}
