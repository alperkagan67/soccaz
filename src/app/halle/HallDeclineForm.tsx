"use client";

// 011 M2b: Ablehnen einer Hallenanfrage mit Grund (Auswahlliste, Pflicht) und Anmerkung (optional 3 bis 200 Zeichen, bei „sonstiges“ Pflicht).
// Bestehende Bausteine: Form (Fehler am Feld, Eingaben bleiben, Fokus auf das erste fehlerhafte Feld), Field, Fieldset. Keine Spielernamen im Formular (AC-5).
import { useContext, useState, useSyncExternalStore } from "react";
import { Field, Fieldset, FIELD_CONTROL } from "@/components/ui/Field";
import { Form } from "@/components/ui/Form";
import { FormErrorsContext } from "@/components/ui/form-context";
import { DEFAULT_LOCALE, translator, type Locale } from "@/lib/i18n";
import { DECLINE_CODES, DECLINE_TEXT_MAX, DECLINE_TEXT_MIN, type DeclineCode } from "@/lib/hall-decline";
import type { ActionState } from "@/lib/validation";
import { beiErfolg, beiErledigt, useMeldung, type Erledigt } from "./Antwort";

type Props = {
  /** Server-Aktion (vorher, formData) => ActionState; die Ids und die Runde sind schon gebunden oder kommen als Hidden-Felder. */
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  /** Eindeutiger Teil für die Element-IDs (je Karte verschieden), zum Beispiel matchId und venueId. */
  uid: string;
  /** Runde der Anfrage (Plan 011 M2, 3.1): kommt als Hidden-Feld mit, damit eine veraltete Seite abgelehnt werden kann. Optional bis zur Anbindung. */
  round?: number | null;
  /** Hinweis im Formular (z. B. "Die Ablehnung ist endgültig."), sichtbar vor dem Absenden. */
  notice?: string;
  /** Rückmeldung nach Erfolg, oben auf der Seite (die Karte verschwindet). */
  erfolg?: string;
  /** Wird gerufen, wenn die Antwort sagt, dass die Anfrage erledigt ist (Backlog 680); die Server-Aktion bleibt unverändert die Form-Aktion (Absenden ohne JavaScript). */
  onErledigt?: (e: Erledigt) => void;
  /** Sprache der Texte (Standard Deutsch). */
  locale?: Locale;
};

/** Fehler der Radiogruppe: unter der Gruppe, mit Symbol und Wort, `role="alert"` (wie `Field`). */
function GroupError({ id }: { id: string }) {
  const message = useContext(FormErrorsContext).reasonCode;
  if (!message) return null;
  return (
    <p id={id} role="alert" className="error flex items-start gap-2 text-sm" data-testid="error-reasonCode">
      <span aria-hidden>⚠</span>
      <span>{message}</span>
    </p>
  );
}

function Reason({ uid, other, locale }: { uid: string; other: boolean; locale: Locale }) {
  const tr = translator(locale);
  return (
    <Field
      name="reason"
      label={tr("halle.ablehnen.anmerkung")}
      required={other}
      hint={tr(other ? "halle.ablehnen.hinweisPflicht" : "halle.ablehnen.hinweisOptional", { min: DECLINE_TEXT_MIN, max: DECLINE_TEXT_MAX })}
      locale={locale}
    >
      <textarea id={`reason-${uid}`} rows={3} maxLength={DECLINE_TEXT_MAX * 2} className={FIELD_CONTROL} />
    </Field>
  );
}

/** Die Felder (Grund und Anmerkung); eigene Komponente, damit die Struktur ohne `Form` prüfbar ist. */
export function HallDeclineFields({ uid, locale = DEFAULT_LOCALE }: { uid: string; locale?: Locale }) {
  const tr = translator(locale);
  const [code, setCode] = useState<DeclineCode | "">("");
  const groupError = useContext(FormErrorsContext).reasonCode;
  const groupErrorId = `reasonCode-${uid}-error`;
  return (
    <>
      <Fieldset legend={tr("halle.ablehnen.legende")}>
        <div role="radiogroup" aria-required="true" aria-describedby={groupErrorId} className="space-y-2">
          {DECLINE_CODES.map((value, index) => (
            <label key={value} className="flex min-h-[var(--tap)] cursor-pointer items-center gap-3 rounded-[10px] border border-line px-3">
              <input type="radio" name="reasonCode" value={value} checked={code === value} onChange={() => setCode(value)} aria-invalid={groupError && index === 0 ? true : undefined} aria-describedby={groupError ? groupErrorId : undefined} className="ui-focus h-5 w-5" />
              <span className="text-base">{tr(`halle.ablehnen.code.${value}`)}</span>
            </label>
          ))}
        </div>
        <GroupError id={groupErrorId} />
      </Fieldset>
      <Reason uid={uid} other={code === "sonstiges"} locale={locale} />
    </>
  );
}

const niemals = () => () => {};

export function HallDeclineForm({ action, uid, round = null, notice, erfolg, onErledigt, locale = DEFAULT_LOCALE }: Props) {
  const tr = translator(locale);
  const melde = useMeldung();
  // VOR der Hydration bleibt die Server-Aktion selbst im Formular (Absenden ohne JavaScript, useFormAction); erst danach wird sie um die Rückmeldung ergänzt.
  const bereit = useSyncExternalStore(niemals, () => true, () => false);
  const mitMeldung = (prev: ActionState, data: FormData) => beiErfolg(onErledigt ? beiErledigt(action(prev, data), onErledigt) : action(prev, data), melde, erfolg!);
  return (
    <Form action={bereit && erfolg ? mitMeldung : action} submitLabel={tr("halle.ablehnen.senden")} danger>
      {notice && (
        <p className="text-sm font-semibold" data-testid="decline-final-note">
          <span aria-hidden>■ </span>
          {notice}
        </p>
      )}
      {round !== null && <input type="hidden" name="round" value={String(round)} />}
      <HallDeclineFields uid={uid} locale={locale} />
    </Form>
  );
}
