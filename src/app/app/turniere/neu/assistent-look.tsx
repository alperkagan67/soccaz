"use client";

// Bausteine für den Look der Musterseite „Turnier anlegen“ (Klassen in assistent-look.css, nur unter .assistent-look).
// Auswahl als große Karten (native Radiofelder, per Tastatur und Screenreader wie gewohnt), Eingaben als Kacheln, Zähler, Schalter.
// Alles Darstellung; Werte, Regeln und Prüfung bleiben im Assistenten und in src/lib/turnier-assistent.ts.
import { cloneElement, isValidElement, useId, useState, type CSSProperties, type ReactElement, type ReactNode } from "react";
import { DEFAULT_LOCALE, translate } from "@/lib/i18n";

const svg = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2.4, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true, focusable: false } as const;
export const IconHaken = () => (
  <svg {...svg}>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);
export const IconPfeilRechts = () => (
  <svg {...svg} className="ak-pfeil">
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
);
export const IconPfeilLinks = () => (
  <svg {...svg} className="ak-pfeil">
    <path d="M19 12H5M11 6l-6 6 6 6" />
  </svg>
);
export const IconKreuz = () => (
  <svg {...svg} className="ak-pfeil">
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
);
export const IconInfo = () => (
  <svg {...svg}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11v5M12 7.8v.2" />
  </svg>
);
export const IconWarnung = () => (
  <svg {...svg}>
    <path d="M12 4l9 16H3L12 4z" />
    <path d="M12 10v4.5M12 17.3v.2" />
  </svg>
);

/** Mitteilung mit Symbol UND Wort (nie nur Farbe). `art` bestimmt nur den Rahmen. */
export function Hinweis({ art = "info", children, ...rest }: { art?: "info" | "warn" | "leise"; children: ReactNode; role?: "status" | "alert"; "data-testid"?: string }) {
  return (
    <p className={`ak-hinweis ak-hinweis-${art}`} {...rest}>
      {art === "warn" ? <IconWarnung /> : <IconInfo />}
      <span>{children}</span>
    </p>
  );
}

export function Fehlerzeile({ id, name, children }: { id: string; name: string; children: ReactNode }) {
  return (
    <p id={id} role="alert" className="ak-fehler" data-testid={`error-${name}`}>
      <IconWarnung />
      <span>{children}</span>
    </p>
  );
}

export type KartenOption = { value: string; children: ReactNode; testId?: string; className?: string };

/** Gruppe großer Auswahlkarten: ein Wert aus mehreren, native Radiofelder (Pfeiltasten, Leertaste), Fehler unter der Gruppe. */
export function Karten({
  name,
  legend,
  legendSichtbar = false,
  wert,
  onWaehle,
  optionen,
  raster,
  fehler,
  kartenKlasse = "",
}: {
  name: string;
  legend: ReactNode;
  legendSichtbar?: boolean;
  wert: string;
  onWaehle: (wert: string) => void;
  optionen: KartenOption[];
  raster: string;
  fehler?: string;
  kartenKlasse?: string;
}) {
  const fehlerId = `field-${name}-error`;
  return (
    <fieldset className="ak-gruppe" data-fehler={fehler ? "true" : undefined}>
      <legend className={legendSichtbar ? undefined : "sr-only"}>{legend}</legend>
      <div className={`ak-raster ${raster}`}>
        {optionen.map((o, i) => (
          <label key={o.value} className={`ak-karte ${wert === o.value ? "ak-an" : ""} ${kartenKlasse} ${o.className ?? ""}`} style={{ "--i": i } as CSSProperties} data-testid={o.testId}>
            <input
              type="radio"
              name={name}
              value={o.value}
              checked={wert === o.value}
              onChange={() => onWaehle(o.value)}
              aria-describedby={fehler ? fehlerId : undefined}
              data-fehler-fokus={fehler && i === 0 ? "" : undefined}
            />
            {o.children}
            <span className="ak-haken" aria-hidden>
              <IconHaken />
            </span>
          </label>
        ))}
      </div>
      {fehler && (
        <Fehlerzeile id={fehlerId} name={name}>
          {fehler}
        </Fehlerzeile>
      )}
    </fieldset>
  );
}

/** Eingabe als Kachel: Beschriftung klein oben, Wert groß darunter. Beschriftung, Hinweis und Fehler hängen wie bei `Field` am Eingabeelement. */
export function Kachel({ name, label, required = false, hint, error, children, index }: { name: string; label: ReactNode; required?: boolean; hint?: ReactNode; error?: string; children: ReactElement<Record<string, unknown>>; index?: number }) {
  if (!isValidElement(children)) throw new Error("Kachel braucht genau ein Eingabeelement.");
  const id = (children.props.id as string | undefined) ?? `field-${name}`;
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const control = cloneElement(children, {
    id,
    name,
    required: required || undefined,
    "aria-required": required || undefined,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": [hintId, errorId].filter(Boolean).join(" ") || undefined,
    className: `ak-eingabe ${(children.props.className as string | undefined) ?? ""}`,
  });
  return (
    <div className="ak-feld" data-fehler={error ? "true" : undefined} data-field={name} style={{ "--i": index ?? 0 } as CSSProperties}>
      <label htmlFor={id} className="ak-feld-kachel">
        <span className="ak-feld-label">
          <span>{label}</span>
          {required && <span className="ak-feld-pflicht">{translate(DEFAULT_LOCALE, "ui.required")}</span>}
        </span>
        {control}
      </label>
      {hint && (
        <p id={hintId} className="ak-hilfe">
          {hint}
        </p>
      )}
      {error && errorId && (
        <Fehlerzeile id={errorId} name={name}>
          {error}
        </Fehlerzeile>
      )}
    </div>
  );
}

/** Zähler mit zwei großen Tasten statt einer Zahleneingabe. `anzeige` formatiert den Wert (z. B. „1 Std. 15 Min.“). */
export function Zaehler({
  label,
  wert,
  min,
  max,
  schritt,
  onAendere,
  anzeige,
  einheit,
  testId,
  fehler,
  name,
  gross,
}: {
  label: string;
  wert: number;
  min: number;
  max: number;
  schritt: number;
  onAendere: (neu: number) => void;
  anzeige: ReactNode;
  einheit?: string;
  testId?: string;
  fehler?: string;
  name: string;
  /** Zweiter, größerer Schritt (z. B. eine Woche): zwei weitere Tasten außen. */
  gross?: { schritt: number; weniger: string; mehr: string; zeichenWeniger?: string; zeichenMehr?: string };
}) {
  const id = useId();
  const klemme = (n: number) => Math.min(max, Math.max(min, n));
  return (
    <div className="ak-feld" data-fehler={fehler ? "true" : undefined} data-field={name} data-testid={testId}>
      <p id={`${id}-label`} className="ak-feld-label" style={{ marginBottom: "0.5rem" }}>
        {label}
      </p>
      <div role="group" aria-labelledby={`${id}-label`} className="ak-zaehler" tabIndex={fehler ? -1 : undefined} data-fehler-fokus={fehler ? "" : undefined} aria-describedby={fehler ? `${id}-fehler` : undefined}>
        {gross && (
          <button type="button" className="ak-btn ak-btn-leise ak-rund ak-gross" aria-label={`${label}: ${gross.weniger}`} aria-disabled={wert - gross.schritt < min || undefined} onClick={() => wert - gross.schritt >= min && onAendere(klemme(wert - gross.schritt))}>
            <span aria-hidden>{gross.zeichenWeniger ?? "«"}</span>
          </button>
        )}
        <button type="button" className="ak-btn ak-btn-leise ak-rund" aria-label={`${label}: weniger`} aria-disabled={wert <= min || undefined} onClick={() => wert > min && onAendere(klemme(wert - schritt))}>
          <span aria-hidden>−</span>
        </button>
        <output aria-live="polite" className="ak-zaehler-wert">
          {anzeige}
          {einheit && <span className="ak-zaehler-einheit">{einheit}</span>}
        </output>
        <button type="button" className="ak-btn ak-btn-leise ak-rund" aria-label={`${label}: mehr`} aria-disabled={wert >= max || undefined} onClick={() => wert < max && onAendere(klemme(wert + schritt))}>
          <span aria-hidden>+</span>
        </button>
        {gross && (
          <button type="button" className="ak-btn ak-btn-leise ak-rund ak-gross" aria-label={`${label}: ${gross.mehr}`} aria-disabled={wert + gross.schritt > max || undefined} onClick={() => wert + gross.schritt <= max && onAendere(klemme(wert + gross.schritt))}>
            <span aria-hidden>{gross.zeichenMehr ?? "»"}</span>
          </button>
        )}
      </div>
      {fehler && (
        <Fehlerzeile id={`${id}-fehler`} name={name}>
          {fehler}
        </Fehlerzeile>
      )}
    </div>
  );
}

/** Schalter (an/aus) als große Zeile. */
export function Schalter({ titel, text, an, onAendere, testId }: { titel: ReactNode; text: ReactNode; an: boolean; onAendere: (an: boolean) => void; testId?: string }) {
  return (
    <label className="ak-schalter" data-testid={testId}>
      <span>
        <span className="ak-schalter-titel">{titel}</span>
        <span className="ak-schalter-text">{text}</span>
      </span>
      <input type="checkbox" role="switch" checked={an} onChange={(e) => onAendere(e.target.checked)} />
      <span className="ak-schiene" aria-hidden />
    </label>
  );
}

/** Schnellwahl als Pillen (ein Wert aus wenigen, z. B. Uhrzeiten). */
export function Pillen({ name, legend, wert, optionen, onWaehle }: { name: string; legend: string; wert: string; optionen: string[]; onWaehle: (wert: string) => void }) {
  return (
    <fieldset className="ak-gruppe">
      <legend className="sr-only">{legend}</legend>
      <div className="ak-schnell">
        {optionen.map((o) => (
          <label key={o} className="ak-pille">
            <input type="radio" name={name} value={o} checked={wert === o} onChange={() => onWaehle(o)} />
            {o}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Teams als Punkte (eine Karte zeigt so, wie viele Teams es sind). */
export function Punkte({ n }: { n: number }) {
  return (
    <span className="ak-pips" style={{ "--spalten": n === 6 ? 3 : 4 } as CSSProperties} aria-hidden>
      {Array.from({ length: n }, (_, i) => (
        <span key={i} />
      ))}
    </span>
  );
}

/** Gezeichnetes Spielfeld (Symbol für Hallenkarten). */
export const FeldSymbol = () => (
  <svg className="ak-feldsymbol" viewBox="0 0 56 68" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden focusable={false}>
    <rect x="2" y="2" width="52" height="64" rx="5" />
    <path d="M2 34h52" />
    <circle cx="28" cy="34" r="8" />
    <path d="M17 2v9h22V2M17 66v-9h22v9" />
  </svg>
);

/** Tage als Karten zum Wischen: die nächsten `anzahl` Tage ab `ab` (JJJJ-MM-TT). */
export function Tage({ ab, anzahl = 14, wert, onWaehle }: { ab: string; anzahl?: number; wert: string; onWaehle: (tag: string) => void }) {
  const start = new Date(`${ab}T12:00:00Z`);
  const tage = Array.from({ length: anzahl }, (_, i) => new Date(start.getTime() + i * 86_400_000));
  const teil = (d: Date, opt: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("de-DE", { ...opt, timeZone: "UTC" }).format(d);
  return (
    <fieldset className="ak-gruppe">
      <legend className="sr-only">Tag wählen</legend>
      <div className="ak-tage">
        {tage.map((d) => {
          const iso = d.toISOString().slice(0, 10);
          return (
            <label key={iso} className={`ak-karte ak-tag ${wert === iso ? "ak-an" : ""}`}>
              <input type="radio" name="datum-schnell" value={iso} checked={wert === iso} onChange={() => onWaehle(iso)} aria-label={teil(d, { weekday: "long", day: "numeric", month: "long" })} />
              <span className="ak-tag-wochentag">{teil(d, { weekday: "short" })}</span>
              <span className="ak-tag-zahl">{teil(d, { day: "numeric" })}</span>
              <span className="ak-tag-monat">{teil(d, { month: "short" })}</span>
            </label>
          );
        })}
      </div>
      <p className="ak-hilfe ak-wisch">Wische zur Seite für weitere Tage. Noch weiter: „Anderes Datum wählen“.</p>
    </fieldset>
  );
}

const TAG_MS = 86_400_000;
const tagMs = (iso: string) => new Date(`${iso}T12:00:00Z`).getTime();
const ISO_TAG = /^\d{4}-\d{2}-\d{2}$/;
const UHR = /^(\d{2}):(\d{2})$/;
/** Tag ausgeschrieben, deutsch: „Samstag, 12. Dezember 2026“ (nie „dd.mm.yyyy“). */
export function datumLang(iso: string): string {
  if (!ISO_TAG.test(iso)) return "";
  return new Intl.DateTimeFormat("de-DE", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(tagMs(iso)));
}
/** Kurz: „Sa., 12.12.“ für Zeilen mit wenig Platz. */
export function datumKurz(iso: string): string {
  if (!ISO_TAG.test(iso)) return "";
  return new Intl.DateTimeFormat("de-DE", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: "UTC" }).format(new Date(tagMs(iso)));
}
/** Uhrzeit „HH:MM“ in Minuten seit Mitternacht, sonst null. */
export function uhrMinuten(uhr: string): number | null {
  const m = UHR.exec(uhr);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}
export const uhrText = (minuten: number): string => `${String(Math.floor(minuten / 60)).padStart(2, "0")}:${String(minuten % 60).padStart(2, "0")}`;

/** Tag wählen ohne Browserfeld: Tag für Tag oder eine Woche weiter, ausgeschrieben und deutsch. Bleibt Tastatur- und Screenreader-tauglich (Tasten mit Namen, Wert als Live-Region). */
export function DatumZaehler({ name, label, wert, ab, onAendere, fehler, testId }: { name: string; label: string; wert: string; ab: string; onAendere: (iso: string) => void; fehler?: string; testId?: string }) {
  const tage = ISO_TAG.test(wert) ? Math.round((tagMs(wert) - tagMs(ab)) / TAG_MS) : -1;
  return (
    <>
    <Zaehler
      name={name}
      label={label}
      wert={tage}
      min={0}
      max={730}
      schritt={1}
      gross={{ schritt: 7, weniger: "−7 Tage, eine Woche früher", mehr: "+7 Tage, eine Woche später", zeichenWeniger: "−7", zeichenMehr: "+7" }}
      onAendere={(n) => onAendere(new Date(tagMs(ab) + n * TAG_MS).toISOString().slice(0, 10))}
      anzeige={tage >= 0 ? datumLang(wert) : <span className="ak-leer-wert">Noch nicht gewählt</span>}
      fehler={fehler}
      testId={testId}
    />
    <p className="ak-hilfe">− und + ändern um einen Tag, −7 und +7 um eine Woche.</p>
    </>
  );
}

/** Uhrzeit wählen ohne Browserfeld: Schritte (Standard 30 Minuten), „19:30 Uhr“. */
export function UhrZaehler({ name, label, wert, schritt = 30, onAendere, fehler, testId, start = "18:00" }: { name: string; label: string; wert: string; schritt?: number; onAendere: (uhr: string) => void; fehler?: string; testId?: string; start?: string }) {
  const min = uhrMinuten(wert);
  const basis = uhrMinuten(start) ?? 18 * 60;
  return (
    <Zaehler
      name={name}
      label={label}
      wert={min ?? basis - schritt / 2}
      min={0}
      max={24 * 60 - schritt}
      schritt={min === null ? Math.ceil(schritt / 2) : schritt}
      onAendere={(n) => onAendere(uhrText(min === null ? basis : n))}
      anzeige={min === null ? <span className="ak-leer-wert">Noch nicht gewählt</span> : `${wert} Uhr`}
      fehler={fehler}
      testId={testId}
    />
  );
}

/** Die ISO-Tage der Tageskarten (gleiche Rechnung wie `Tage`), damit andere Teile wissen, ob ein Tag eine Karte hat. */
export function tageAb(ab: string, anzahl = 14): string[] {
  const start = new Date(`${ab}T12:00:00Z`);
  return Array.from({ length: anzahl }, (_, i) => new Date(start.getTime() + i * 86_400_000).toISOString().slice(0, 10));
}

/** Zeigt die Kinder erst auf Wunsch (Knopf), sofort wenn `offen` (z. B. bei Fehler oder einem Wert außerhalb der Schnellwahl). */
export function AufWunsch({ offen, knopf, children }: { offen: boolean; knopf: string; children: ReactNode }) {
  const [auf, setAuf] = useState(false);
  if (offen && !auf) setAuf(true); // einmal offen (Fehler, eigener Wert), bleibt es offen: nichts klappt unter den Fingern zu
  if (offen || auf) return <>{children}</>;
  return (
    <button type="button" className="ak-btn ak-btn-leise ak-btn-klein ak-mehr" aria-expanded="false" onClick={() => setAuf(true)}>
      {knopf}
    </button>
  );
}
