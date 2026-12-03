"use client";

// Hallen-Onboarding (Vertrag 013 Version 3, M2d, AC-25): die fünf Schritte als Inhalt für den Baustein `Assistent`. Die Schrittdefinition (Felder, nichtSpeichern) und die Prüfung stehen in
// `src/lib/venue-onboarding.ts` und laufen am Server genauso (Aktion `requestVenueAction`). Diese Datei enthält nur Oberfläche und Texte. Die Schritte stehen außerhalb der Komponente
// (stabile Identität: der Baustein leitet daraus die Entwurfs-Schritte ab).
import Link from "next/link";
import { Fragment, useState, type ReactNode } from "react";
import { Assistent, type AssistentSchritt, type SchrittProps } from "@/components/ui/Assistent";
import { Field, FIELD_CONTROL } from "@/components/ui/Field";
import { DEFAULT_LOCALE, translate } from "@/lib/i18n";
import { istVorschlag, montagZeiten, STANDARD_BIS, STANDARD_VON, VORSCHLAG_HINWEIS, werktageUebernommen, WERKTAGE_HINWEIS, WERKTAGE_TASTE, WOCHENTAGE } from "@/lib/halle-kalender";
import { formatEuro, parseEuro } from "@/lib/money";
import { CITIES } from "@/lib/validation";
import { ONBOARDING_ID, ONBOARDING_STEPS, validateStep, type OnboardingStepId } from "@/lib/venue-onboarding";
import type { ActionState } from "@/lib/validation";

/** Entwurfsschluessel je Ablauf (R-T335): ein neuer Antrag und jede erneute Anfrage haben getrennte Entwuerfe, sonst wuerden Werte einer anderen Halle gesendet. */
export const onboardingDraftId = (resubmitVenueId?: string | null): string => (resubmitVenueId ? `${ONBOARDING_ID}-erneut-${resubmitVenueId}` : ONBOARDING_ID);

const t = (key: Parameters<typeof translate>[1]) => translate(DEFAULT_LOCALE, key);
const info = (id: OnboardingStepId) => ONBOARDING_STEPS.find((s) => s.id === id)!;

/** Häkchen als gesteuertes Feld: der Wert ist "on" oder leer (wie im FormData). */
function Check({ name, label, p, required = false, hint }: { name: string; label: ReactNode; p: SchrittProps; required?: boolean; hint?: ReactNode }) {
  return (
    <Field name={name} label={label} required={required} hint={hint} error={p.fehler[name]}>
      <input type="checkbox" className="h-5 w-5 ui-focus" checked={p.werte[name] === "on"} onChange={(e) => p.setze(name, e.target.checked ? "on" : "")} />
    </Field>
  );
}

/** Komfort-Taste im Schritt Öffnungszeiten: Montag auf Dienstag bis Freitag übernehmen; ersetzt vorhandene Zeiten (der Text sagt es vorher) und meldet das Ergebnis als Status. */
function WerktageTaste({ p }: { p: SchrittProps }) {
  const [meldung, setMeldung] = useState<string | null>(null);
  const zeiten = montagZeiten(p.werte["open-1"] === "on", p.werte["von-1"] ?? "", p.werte["bis-1"] ?? "");
  const uebernehmen = () => {
    if (!zeiten) return;
    for (const n of [2, 3, 4, 5]) {
      p.setze(`open-${n}`, "on");
      p.setze(`von-${n}`, zeiten.von);
      p.setze(`bis-${n}`, zeiten.bis);
    }
    setMeldung(werktageUebernommen(zeiten.von, zeiten.bis, "Mit „Weiter“ geht es zum nächsten Schritt."));
  };
  return (
    <div className="space-y-1" data-testid="werktage-uebernehmen">
      {zeiten && (
        <>
          <button type="button" className="btn btn-ghost" aria-describedby="werktage-hinweis" onClick={uebernehmen} data-testid="werktage-taste">
            {WERKTAGE_TASTE}
          </button>
          <p id="werktage-hinweis" className="text-xs text-muted">
            {WERKTAGE_HINWEIS}
          </p>
        </>
      )}
      <div role="status" data-testid="werktage-meldung" className="text-sm font-semibold">
        {meldung && (
          <p>
            <span aria-hidden>✓ </span>
            {meldung}
          </p>
        )}
      </div>
    </div>
  );
}

/** Kurztext der Öffnungszeiten für die Zusammenfassung: "Mo 17:00 bis 21:30, Sa 10:00 bis 00:00". */
function zeitenText(w: SchrittProps["werte"]): string {
  const tage = [1, 2, 3, 4, 5, 6, 7].filter((n) => w[`open-${n}`] === "on").map((n) => `${WOCHENTAGE[n - 1].slice(0, 2)} ${w[`von-${n}`] || "?"} bis ${w[`bis-${n}`] || "?"}`);
  return tage.length ? tage.join(", ") : "—";
}

function Summary({ p }: { p: SchrittProps }) {
  const w = p.werte;
  const euro = (v: string | undefined) => {
    const cents = parseEuro(v ?? "");
    return cents === null ? "—" : formatEuro(cents);
  };
  const row = (label: string, value: ReactNode, key: string) => (
    <div key={key} className="flex flex-wrap justify-between gap-x-4 gap-y-1 border-b border-line py-2" data-testid={`summary-${key}`}>
      <dt className="text-muted">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
  return (
    <dl className="text-sm" data-testid="onboarding-summary">
      {row("Name", w.name, "name")}
      {row("Stadt", w.city, "city")}
      {row("Adresse", w.address, "address")}
      {row("Kontakt", w.contact || "—", "contact")}
      {!w.contact ? (
        <p className="py-2 text-sm font-medium" role="note" data-testid="summary-contact-missing">
          Der Kontakt wird nicht im Entwurf gespeichert. Bitte gehe mit „Zurück“ zu Schritt 1 und gib ihn erneut ein.
        </p>
      ) : null}
      {row("Anzahl Plätze", w.courts, "courts")}
      {row("Boden", w.surface || "—", "surface")}
      {row("Duschen", w.hasShowers === "on" ? "ja" : "nein", "showers")}
      {row("Parkplatz", w.hasParking === "on" ? "ja" : "nein", "parking")}
      {row("Öffnungszeiten", zeitenText(w), "zeiten")}
      {row("Hallenmiete je Termin, 60 Minuten", euro(w.price60), "price60")}
      {row("Hallenmiete je Termin, 90 Minuten", euro(w.price90), "price90")}
    </dl>
  );
}

/** Die sechs Schritte. `commissionPercent` kommt vom Server (Standardsatz laut 012, nur Anzeige). */
export function buildHalleSteps(commissionPercent: number): readonly AssistentSchritt[] {
  return [
    {
      ...info("halle"),
      titel: "Deine Halle",
      kurz: "Halle",
      beschreibung: "Wie heißt die Halle und wo steht sie? Nach der Freischaltung sehen auch die Spieler diese Angaben.",
      pruefe: (w) => validateStep("halle", w),
      render: (p) => (
        <>
          <Field name="name" label="Name der Halle" required error={p.fehler.name}>
            <input className={FIELD_CONTROL} autoComplete="off" {...p.feld("name")} />
          </Field>
          <Field name="city" label="Stadt" required error={p.fehler.city}>
            <select className={FIELD_CONTROL} {...p.feld("city")}>
              <option value="">Bitte wählen</option>
              {CITIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </Field>
          <Field name="address" label="Adresse" required error={p.fehler.address}>
            <input className={FIELD_CONTROL} autoComplete="off" {...p.feld("address")} />
          </Field>
          <Field name="contact" label="Kontakt (E-Mail oder Telefon)" required hint="Nur für uns, damit wir dich bei Rückfragen erreichen. Nicht öffentlich und nicht im Entwurf gespeichert." error={p.fehler.contact}>
            <input className={FIELD_CONTROL} autoComplete="off" {...p.feld("contact")} />
          </Field>
        </>
      ),
    },
    {
      ...info("plaetze"),
      titel: "Plätze",
      kurz: "Plätze",
      beschreibung: "Wie viele Plätze hat die Halle?",
      pruefe: (w) => validateStep("plaetze", w),
      render: (p) => (
        <>
          <Field name="courts" label="Anzahl Plätze" required hint="Eine ganze Zahl von 1 bis 20." error={p.fehler.courts}>
            <input className={FIELD_CONTROL} inputMode="numeric" autoComplete="off" {...p.feld("courts")} />
          </Field>
          <Field name="surface" label="Boden (optional)" hint="Zum Beispiel Kunstrasen oder Hartboden." error={p.fehler.surface}>
            <input className={FIELD_CONTROL} autoComplete="off" {...p.feld("surface")} />
          </Field>
          <Check name="hasShowers" label="Duschen vorhanden" p={p} />
          <Check name="hasParking" label="Parkplatz vorhanden" p={p} />
        </>
      ),
    },
    {
      ...info("zeiten"),
      titel: "Öffnungszeiten",
      kurz: "Zeiten",
      beschreibung: "Wann ist die Halle für Spiele und Turniere geöffnet? Nur in diesen Zeiten kann sie gewählt werden. Ein Tag ohne Haken ist geschlossen. „Bis 00:00“ heißt bis Mitternacht. Sperrzeiten trägst du später ein.",
      pruefe: (w) => validateStep("zeiten", w),
      render: (p) => (
        <>
          {p.fehler.zeiten && (
            <p className="error flex items-start gap-2 text-sm" role="alert" data-testid="error-zeiten">
              <span aria-hidden>⚠</span>
              <span>{p.fehler.zeiten}</span>
            </p>
          )}
          {[1, 2, 3, 4, 5, 6, 7].map((n) => (
            <Fragment key={n}>
            <fieldset className="space-y-2 rounded-[10px] border border-line p-3" data-testid={`tag-${n}`}>
              <legend className="sr-only">{WOCHENTAGE[n - 1]}</legend>
              <label className="flex min-h-[var(--tap)] cursor-pointer items-center gap-3">
                <input type="checkbox" className="h-5 w-5 ui-focus" name={`open-${n}`} checked={p.werte[`open-${n}`] === "on"} onChange={(e) => { p.setze(`open-${n}`, e.target.checked ? "on" : ""); if (e.target.checked) { if (!p.werte[`von-${n}`]) p.setze(`von-${n}`, STANDARD_VON); if (!p.werte[`bis-${n}`]) p.setze(`bis-${n}`, STANDARD_BIS); } }} />
                <span className="text-base font-semibold">{WOCHENTAGE[n - 1]} geöffnet</span>
              </label>
              {p.werte[`open-${n}`] === "on" && ( // Von und Bis erst mit Haken: ein geschlossener Tag zeigt keine Zeiten
                <div className="grid grid-cols-2 gap-3">
                  <Field name={`von-${n}`} label="Von" error={p.fehler[`von-${n}`]}>
                    <input className={FIELD_CONTROL} type="time" step={900} {...p.feld(`von-${n}`)} />
                  </Field>
                  <Field name={`bis-${n}`} label="Bis" error={p.fehler[`bis-${n}`]}>
                    <input className={FIELD_CONTROL} type="time" step={900} {...p.feld(`bis-${n}`)} />
                  </Field>
                </div>
              )}
              {p.werte[`open-${n}`] === "on" && istVorschlag(p.werte[`von-${n}`] ?? "", p.werte[`bis-${n}`] ?? "") && <p className="text-sm text-muted" data-testid={`vorschlag-${n}`}>{VORSCHLAG_HINWEIS}</p>}
            </fieldset>
            {n === 1 && <WerktageTaste p={p} />}
            </Fragment>
          ))}
        </>
      ),
    },
    {
      ...info("preise"),
      titel: "Preise",
      kurz: "Preise",
      beschreibung: "Was kostet die Halle je Termin? Der Preis gilt für alle Plätze und ist die Hallenmiete (kein Spielerpreis).",
      pruefe: (w) => validateStep("preise", w),
      render: (p) => (
        <>
          <Field name="price60" label="Hallenmiete je Termin, 60 Minuten (Euro)" required hint="Zwischen 1,00 und 1.000,00 Euro, zum Beispiel 40,00." error={p.fehler.price60}>
            <input className={FIELD_CONTROL} inputMode="decimal" autoComplete="off" {...p.feld("price60")} />
          </Field>
          <Field name="price90" label="Hallenmiete je Termin, 90 Minuten (Euro)" required hint="Zwischen 1,00 und 1.000,00 Euro, zum Beispiel 55,00." error={p.fehler.price90}>
            <input className={FIELD_CONTROL} inputMode="decimal" autoComplete="off" {...p.feld("price90")} />
          </Field>
        </>
      ),
    },
    {
      ...info("zusammenfassung"),
      titel: "Zusammenfassung",
      kurz: "Prüfen",
      beschreibung: "Stimmt alles? Mit „Zurück“ kannst du etwas ändern.",
      pruefe: (w) => validateStep("zusammenfassung", w),
      render: (p) => <Summary p={p} />,
    },
    {
      ...info("abschluss"),
      titel: "Anfrage senden",
      kurz: "Senden",
      beschreibung: `Für gebuchte Spiele berechnet Socaz eine Provision von ${commissionPercent.toFixed(2).replace(".", ",")} % der Hallenmiete.`,
      pruefe: (w) => validateStep("abschluss", w),
      render: (p) => (
        <>
          <div className="space-y-2 rounded-[10px] border border-line p-3" data-testid="onboarding-terms">
            <p className="text-xs font-semibold uppercase" data-testid="onboarding-terms-draft">
              {t("hallen.onboarding.terms.draftNote")}
            </p>
            <p className="text-sm">{t("hallen.onboarding.terms.entwurf")}</p>
          </div>
          <Check name="terms" label="Ich bestätige die Bedingungen (Entwurf)" required p={p} />
        </>
      ),
    },
  ];
}

export function HalleOnboarding({ commissionPercent, abschlussAction, anfangswerte, resubmitVenueId }: { commissionPercent: number; resubmitVenueId?: string | null; abschlussAction: (prev: ActionState, formData: FormData) => Promise<ActionState>; anfangswerte?: Record<string, string> }) {
  return (
    <Assistent
      id={onboardingDraftId(resubmitVenueId)}
      titel="Anmeldung der Halle"
      schritte={buildHalleSteps(commissionPercent)}
      anfangswerte={anfangswerte}
      abschlussLabel="Anfrage senden"
      abschlussAction={abschlussAction}
      erfolg={
        <p data-testid="onboarding-done">
          Anfrage gesendet. Wir prüfen sie und melden uns. Den Stand siehst du unter <Link href="/halle" className="underline">Meine Halle</Link>. Bis zur Freischaltung ist die Halle nicht sichtbar und nicht buchbar.
        </p>
      }
    />
  );
}
