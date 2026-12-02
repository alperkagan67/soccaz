"use client";

// Datum und Uhrzeit (Vertrag 013 M2-3a, K15): natives <input type="datetime-local"> in einem `Field`.
// Der Wert bleibt der heutige String "YYYY-MM-DDTHH:mm" in Berliner Ortszeit (src/lib/time.ts).
import type { ChangeEvent, Ref } from "react";
import { DEFAULT_LOCALE, translate } from "@/lib/i18n";
import { formatDateTime, parseBerlinLocal } from "@/lib/time";
import { Field, FIELD_CONTROL } from "./Field";

export type DateTimeFieldProps = {
  name: string;
  label: string;
  /** Startwert "YYYY-MM-DDTHH:mm" (Berliner Zeit). */
  value?: string;
  /** Grenzen im selben Format; sie stehen zusätzlich in Worten unter dem Feld. */
  min?: string;
  max?: string;
  required?: boolean;
  error?: string;
  /** Raster in Sekunden (Standard 900 = 15 Minuten wie überall im Produkt). */
  step?: number;
  /** Zusätzlicher Hinweis hinter dem Standardhinweis (z. B. "Mindestens 24 Stunden im Voraus."). */
  zusatz?: string;
  /** Kein Hinweis unter dem Feld (nur wenn die Maske den Zusammenhang schon erklärt). */
  ohneHinweis?: boolean;
  onChange?: (e: ChangeEvent<HTMLInputElement>) => void;
  inputRef?: Ref<HTMLInputElement>;
};

function when(local: string | undefined, key: "ui.dateTimeMin" | "ui.dateTimeMax"): string | null {
  const date = local ? parseBerlinLocal(local) : null;
  return date ? translate(DEFAULT_LOCALE, key, { when: formatDateTime(date) }) : null;
}

/**
 * Volle Breite (`w-full min-w-0`), damit der Wert auf 390 px nicht abgeschnitten wird; mindestens 44 px hoch, Schrift 16 px.
 * Unter dem Feld: Zeitzone („Uhrzeit in deutscher Zeit“) und, wenn gesetzt, frühester und spätester Zeitpunkt in Worten.
 */
export function DateTimeField({ name, label, value, min, max, required, error, step = 900, zusatz, ohneHinweis, onChange, inputRef }: DateTimeFieldProps) {
  const parts = ohneHinweis ? [] : [translate(DEFAULT_LOCALE, "ui.dateTimeHint"), when(min, "ui.dateTimeMin"), when(max, "ui.dateTimeMax"), zusatz].filter(Boolean);
  return (
    <Field name={name} label={label} required={required} error={error} hint={parts.length > 0 ? parts.join(" · ") : undefined}>
      <input type="datetime-local" defaultValue={value} min={min} max={max} step={step} onChange={onChange} ref={inputRef} className={FIELD_CONTROL} />
    </Field>
  );
}
