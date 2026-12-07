"use client";

// Mitarbeiter einladen (Vertrag 011 v4, AC-18): ein Feld, ein Knopf. Der Server prüft alles noch einmal.
// Eine Meldung, an EINER Stelle (am Feld); die alte Meldung verschwindet, sobald der nächste Versuch läuft (kein "Bitte prüfe die markierten Felder" zusätzlich).
import { useRef } from "react";
import { Button } from "@/components/ui/Button";
import { Field, FIELD_CONTROL } from "@/components/ui/Field";
import { useFormAction } from "@/components/useFormAction";
import { translator, type Locale } from "@/lib/i18n";
import type { ActionState } from "@/lib/validation";

export function EinladenForm({ action, uid, locale = "de" }: { action: (prev: ActionState, formData: FormData) => Promise<ActionState>; uid: string; locale?: Locale }) {
  const t = translator(locale);
  const { state, pending, onSubmit, formAction } = useFormAction(action);
  const ref = useRef<HTMLFormElement>(null);
  const fehler = !pending ? state?.error : undefined;
  const erfolg = !pending && state?.ok && !state.error;
  return (
    <form
      ref={ref}
      action={formAction}
      onSubmit={(e) => {
        onSubmit(e);
      }}
      className="space-y-4"
      data-testid="einladen-form"
    >
      <Field name="email" label={t("halle.mitarbeiter.email")} locale={locale} required error={fehler} hint={t("halle.mitarbeiter.emailHinweis")}>
        <input id={`mitarbeiter-email-${uid}`} type="email" autoComplete="off" inputMode="email" maxLength={254} className={FIELD_CONTROL} />
      </Field>
      <div>
        <Button type="submit" variant="primary" pending={pending} pendingLabel={t("ui.pending")}>
          {t("halle.mitarbeiter.einladen")}
        </Button>
      </div>
      {erfolg && (
        <p className="text-sm font-semibold" role="status">
          {t("halle.mitarbeiter.eingeladenOk")}
        </p>
      )}
    </form>
  );
}
