"use client";

// Datum (Vertrag 013 M2-3a, K15; Backlog 347 Phase 2): natives <input type="date"> in einem `Field`, einheitlich mit `DateTimeField` und `TimeField`.
// Der Wert bleibt "YYYY-MM-DD". Unter dem Feld: das Format in Worten und, wenn gesetzt, frühester und spätester Tag in Worten.
import type { ChangeEvent, Ref } from "react";
import { DEFAULT_LOCALE, translate, type Locale } from "@/lib/i18n";
import { formatDate } from "@/lib/time";
import { Field, FIELD_CONTROL } from "./Field";

export type DateFieldProps = {
  name: string;
  /** Eigene id, wenn dieselbe Maske mehrfach auf einer Seite steht (sonst `field-<name>`). */
  id?: string;
  label: string;
  /** Startwert "YYYY-MM-DD". */
  value?: string;
  /** Grenzen im selben Format; sie stehen zusätzlich in Worten unter dem Feld. */
  min?: string;
  max?: string;
  required?: boolean;
  error?: string;
  /** Zusätzlicher Hinweis hinter dem Standardhinweis. */
  zusatz?: string;
  /** Kein Hinweis unter dem Feld (nur wenn die Maske den Zusammenhang schon erklärt). */
  ohneHinweis?: boolean;
  onChange?: (e: ChangeEvent<HTMLInputElement>) => void;
  inputRef?: Ref<HTMLInputElement>;
  /** Sprache der Pflichtmarke (Standard Deutsch); die Hinweise unter dem Feld bleiben deutsch, wo sie nicht übersetzt sind. */
  locale?: Locale;
};

function when(day: string | undefined, key: "ui.dateMin" | "ui.dateMax"): string | null {
  const m = day ? /^(\d{4})-(\d{2})-(\d{2})/.exec(day) : null;
  if (!m) return null;
  const date = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12)); // Mittag UTC: dieselbe Kalendertag in Berlin
  return translate(DEFAULT_LOCALE, key, { when: formatDate(date) });
}

/** Volle Breite, mindestens 44 px hoch, Schrift 16 px (kein Zoom am iPhone); der Browser zeigt den Wähler in der Sprache des Geräts. */
export function DateField({ name, id, label, value, min, max, required, error, zusatz, ohneHinweis, onChange, inputRef, locale = DEFAULT_LOCALE }: DateFieldProps) {
  const parts = ohneHinweis ? [] : [translate(DEFAULT_LOCALE, "ui.dateHint"), when(min, "ui.dateMin"), when(max, "ui.dateMax"), zusatz].filter(Boolean);
  return (
    <Field name={name} label={label} required={required} error={error} locale={locale} hint={parts.length > 0 ? parts.join(" · ") : undefined}>
      <input id={id} type="date" defaultValue={value} min={min} max={max} onChange={onChange} ref={inputRef} className={FIELD_CONTROL} />
    </Field>
  );
}
