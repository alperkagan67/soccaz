"use client";

// Uhrzeit (Vertrag 013 M2-3a, K15; Backlog 347 Phase 2): natives <input type="time"> in einem `Field`, einheitlich mit `DateField` und `DateTimeField`.
// Der Wert bleibt "HH:mm" in Berliner Ortszeit. Standard `step` 900 (15 Minuten wie überall im Produkt); der Hinweis nennt Zeitzone und Raster.
import type { ChangeEvent, Ref } from "react";
import { DEFAULT_LOCALE, translate, type Locale } from "@/lib/i18n";
import { Field, FIELD_CONTROL } from "./Field";

export type TimeFieldProps = {
  name: string;
  label: string;
  /** Startwert "HH:mm". */
  value?: string;
  required?: boolean;
  error?: string;
  /** Raster in Sekunden (Standard 900 = 15 Minuten). */
  step?: number;
  /** Kein Hinweis unter dem Feld (nur wenn die Maske den Zusammenhang schon erklärt). */
  ohneHinweis?: boolean;
  onChange?: (e: ChangeEvent<HTMLInputElement>) => void;
  inputRef?: Ref<HTMLInputElement>;
  /** Sprache (Standard Deutsch). */
  locale?: Locale;
};

export function TimeField({ name, label, value, required, error, step = 900, ohneHinweis, onChange, inputRef, locale = DEFAULT_LOCALE }: TimeFieldProps) {
  return (
    <Field name={name} label={label} required={required} error={error} locale={locale} hint={ohneHinweis ? undefined : translate(locale, "ui.timeHint")}>
      <input type="time" defaultValue={value} step={step} onChange={onChange} ref={inputRef} className={FIELD_CONTROL} />
    </Field>
  );
}
