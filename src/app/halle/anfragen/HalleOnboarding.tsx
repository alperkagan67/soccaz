"use client";

// Hallen-Onboarding (Vertrag 013 Version 3, M2d, AC-25): die fünf Schritte als Inhalt für den Baustein `Assistent`. Die Schrittdefinition (Felder) und die Prüfung stehen in
// `src/lib/venue-onboarding.ts` und laufen am Server genauso (Aktion `requestVenueAction`). Diese Datei enthält nur Oberfläche und Texte. Die Schritte stehen außerhalb der Komponente
// (stabile Identität: der Baustein leitet daraus die Entwurfs-Schritte ab).
import Link from "next/link";
import { Fragment, useState, type ReactNode } from "react";
import { Assistent, type AssistentSchritt, type SchrittProps } from "@/components/ui/Assistent";
import { Field, FIELD_CONTROL } from "@/components/ui/Field";
import { DEFAULT_LOCALE, translate, translator, type Locale, type Translator } from "@/lib/i18n";
import { istVorschlag, montagZeiten, STANDARD_BIS, STANDARD_VON } from "@/lib/halle-kalender";
import { stadtLabel } from "@/lib/stadt-text";
import { formatEuro, parseEuro } from "@/lib/money";
import { CITIES } from "@/lib/validation";
import { ONBOARDING_ID, ONBOARDING_STEPS, validateStep, type OnboardingStepId } from "@/lib/venue-onboarding";
import type { ActionState } from "@/lib/validation";

/** Entwurfsschluessel je Ablauf (R-T335): ein neuer Antrag und jede erneute Anfrage haben getrennte Entwuerfe, sonst wuerden Werte einer anderen Halle gesendet. */
export const onboardingDraftId = (resubmitVenueId?: string | null): string => (resubmitVenueId ? `${ONBOARDING_ID}-erneut-${resubmitVenueId}` : ONBOARDING_ID);

type Tag = 1 | 2 | 3 | 4 | 5 | 6 | 7;
const info = (id: OnboardingStepId) => ONBOARDING_STEPS.find((s) => s.id === id)!;

/**
 * Häkchen als gesteuertes Feld: der Wert ist "on" oder leer (wie im FormData). Haken, Text und "Pflichtfeld" liegen in EINEM label-Element mit mindestens 44 px Höhe (wie die Öffnungstage);
 * der Wrapper-Weg über `Field` genügte nicht: das `label` dort ist durch `.label { display: block }` (globals.css) kein Flex-Container.
 */
function Check({ name, label, p, locale, required = false, hint }: { name: string; label: ReactNode; p: SchrittProps; locale: Locale; required?: boolean; hint?: ReactNode }) {
  const id = `field-${name}`;
  const fehler = p.fehler[name];
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = fehler ? `${id}-error` : undefined;
  return (
    <div className="space-y-1" data-field={name}>
      <label htmlFor={id} className="flex min-h-11 cursor-pointer items-center gap-3 text-base">
        <input
          id={id}
          name={name}
          type="checkbox"
          className="h-5 w-5 ui-focus"
          required={required || undefined}
          aria-required={required || undefined}
          aria-invalid={fehler ? true : undefined}
          aria-describedby={[hintId, errorId].filter(Boolean).join(" ") || undefined}
          checked={p.werte[name] === "on"}
          onChange={(e) => p.setze(name, e.target.checked ? "on" : "")}
        />
        <span>
          {label}
          {required && " "}
          {required && <span className="text-xs font-semibold text-ink">{translate(locale, "ui.required")}</span>}
        </span>
      </label>
      {hint && (
        <p id={hintId} className="text-sm text-muted">
          {hint}
        </p>
      )}
      {fehler && (
        <p id={errorId} role="alert" className="error flex items-start gap-2 text-sm" data-testid={`error-${name}`}>
          <span aria-hidden>⚠</span>
          <span>{fehler}</span>
        </p>
      )}
    </div>
  );
}

/** Komfort-Taste im Schritt Öffnungszeiten: Montag auf Dienstag bis Freitag übernehmen; ersetzt vorhandene Zeiten (der Text sagt es vorher) und meldet das Ergebnis als Status. */
function WerktageTaste({ p, tr }: { p: SchrittProps; tr: Translator }) {
  const [meldung, setMeldung] = useState<string | null>(null);
  const zeiten = montagZeiten(p.werte["open-1"] === "on", p.werte["von-1"] ?? "", p.werte["bis-1"] ?? "");
  const uebernehmen = () => {
    if (!zeiten) return;
    for (const n of [2, 3, 4, 5]) {
      p.setze(`open-${n}`, "on");
      p.setze(`von-${n}`, zeiten.von);
      p.setze(`bis-${n}`, zeiten.bis);
    }
    setMeldung(tr("halle.kal.werktage.uebernommen", { von: zeiten.von, bis: zeiten.bis, danach: tr("halle.onb.zeiten.danach") }));
  };
  return (
    <div className="space-y-1" data-testid="werktage-uebernehmen">
      {zeiten && (
        <>
          <button type="button" className="btn btn-ghost" aria-describedby="werktage-hinweis" onClick={uebernehmen} data-testid="werktage-taste">
            {tr("halle.kal.werktage.taste")}
          </button>
          <p id="werktage-hinweis" className="text-xs text-muted">
            {tr("halle.kal.werktage.hinweis")}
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
function zeitenText(w: SchrittProps["werte"], tr: Translator): string {
  const tage = ([1, 2, 3, 4, 5, 6, 7] as Tag[]).filter((n) => w[`open-${n}`] === "on").map((n) => tr("halle.onb.zeitenKurz", { tag: tr(`halle.onb.tagKurz.${n}`), von: w[`von-${n}`] || "?", bis: w[`bis-${n}`] || "?" }));
  return tage.length ? tage.join(", ") : "—";
}

function Summary({ p, locale }: { p: SchrittProps; locale: Locale }) {
  const tr = translator(locale);
  const w = p.werte;
  const euro = (v: string | undefined) => {
    const cents = parseEuro(v ?? "");
    return cents === null ? "—" : formatEuro(cents, locale);
  };
  const row = (label: string, value: ReactNode, key: string) => (
    <div key={key} className="flex flex-wrap justify-between gap-x-4 gap-y-1 border-b border-line py-2" data-testid={`summary-${key}`}>
      <dt className="text-muted">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
  return (
    <dl className="text-sm" data-testid="onboarding-summary">
      {row(tr("halle.onb.sum.name"), w.name, "name")}
      {row(tr("halle.onb.sum.stadt"), stadtLabel(tr, w.city ?? ""), "city")}
      {row(tr("halle.onb.sum.adresse"), w.address, "address")}
      {row(tr("halle.onb.sum.kontakt"), w.contact || "—", "contact")}
      {!w.contact ? (
        <p className="py-2 text-sm font-medium" role="note" data-testid="summary-contact-missing">
          {tr("halle.onb.sum.kontaktFehlt")}
        </p>
      ) : null}
      {row(tr("halle.onb.sum.plaetze"), w.courts, "courts")}
      {row(tr("halle.onb.sum.boden"), w.surface || "—", "surface")}
      {row(tr("halle.onb.sum.duschen"), w.hasShowers === "on" ? tr("halle.onb.sum.ja") : tr("halle.onb.sum.nein"), "showers")}
      {row(tr("halle.onb.sum.parkplatz"), w.hasParking === "on" ? tr("halle.onb.sum.ja") : tr("halle.onb.sum.nein"), "parking")}
      {row(tr("halle.onb.sum.zeiten"), zeitenText(w, tr), "zeiten")}
      {row(tr("halle.onb.sum.p60"), euro(w.price60), "price60")}
      {row(tr("halle.onb.sum.p90"), euro(w.price90), "price90")}
    </dl>
  );
}

/** Die sechs Schritte. `commissionPercent` kommt vom Server (Standardsatz laut 012, nur Anzeige). */
export function buildHalleSteps(commissionPercent: number, locale: Locale = DEFAULT_LOCALE): readonly AssistentSchritt[] {
  const tr = translator(locale);
  const prozent = locale === "en" ? commissionPercent.toFixed(2) : commissionPercent.toFixed(2).replace(".", ",");
  return [
    {
      ...info("halle"),
      titel: tr("halle.onb.halle.titel"),
      kurz: tr("halle.onb.halle.kurz"),
      beschreibung: tr("halle.onb.halle.beschreibung"),
      pruefe: (w) => validateStep("halle", w),
      render: (p) => (
        <>
          <Field name="name" label={tr("halle.onb.halle.name")} required error={p.fehler.name} locale={locale}>
            <input className={FIELD_CONTROL} autoComplete="off" {...p.feld("name")} />
          </Field>
          <Field name="city" label={tr("halle.onb.halle.stadt")} required error={p.fehler.city} locale={locale}>
            <select className={FIELD_CONTROL} {...p.feld("city")}>
              <option value="">{tr("halle.onb.halle.bitteWaehlen")}</option>
              {CITIES.map((c) => (
                <option key={c} value={c}>
                  {stadtLabel(tr, c)}
                </option>
              ))}
            </select>
          </Field>
          <Field name="address" label={tr("halle.onb.halle.adresse")} required error={p.fehler.address} locale={locale}>
            <input className={FIELD_CONTROL} autoComplete="off" {...p.feld("address")} />
          </Field>
          <Field name="contact" label={tr("halle.onb.halle.kontakt")} required hint={tr("halle.onb.halle.kontaktHinweis")} error={p.fehler.contact} locale={locale}>
            <input className={FIELD_CONTROL} autoComplete="off" {...p.feld("contact")} />
          </Field>
        </>
      ),
    },
    {
      ...info("plaetze"),
      titel: tr("halle.onb.plaetze.titel"),
      kurz: tr("halle.onb.plaetze.kurz"),
      beschreibung: tr("halle.onb.plaetze.beschreibung"),
      pruefe: (w) => validateStep("plaetze", w),
      render: (p) => (
        <>
          <Field name="courts" label={tr("halle.onb.plaetze.anzahl")} required hint={tr("halle.onb.plaetze.anzahlHinweis")} error={p.fehler.courts} locale={locale}>
            <input className={FIELD_CONTROL} inputMode="numeric" autoComplete="off" {...p.feld("courts")} />
          </Field>
          <Field name="surface" label={tr("halle.onb.plaetze.boden")} hint={tr("halle.onb.plaetze.bodenHinweis")} error={p.fehler.surface} locale={locale}>
            <input className={FIELD_CONTROL} autoComplete="off" {...p.feld("surface")} />
          </Field>
          <Check name="hasShowers" label={tr("halle.onb.plaetze.duschen")} p={p} locale={locale} />
          <Check name="hasParking" label={tr("halle.onb.plaetze.parkplatz")} p={p} locale={locale} />
        </>
      ),
    },
    {
      ...info("zeiten"),
      titel: tr("halle.onb.zeiten.titel"),
      kurz: tr("halle.onb.zeiten.kurz"),
      beschreibung: tr("halle.onb.zeiten.beschreibung"),
      pruefe: (w) => validateStep("zeiten", w),
      render: (p) => (
        <>
          {p.fehler.zeiten && (
            <p className="error flex items-start gap-2 text-sm" role="alert" data-testid="error-zeiten">
              <span aria-hidden>⚠</span>
              <span>{p.fehler.zeiten}</span>
            </p>
          )}
          {([1, 2, 3, 4, 5, 6, 7] as Tag[]).map((n) => (
            <Fragment key={n}>
            <fieldset className="space-y-2 rounded-[10px] border border-line p-3" data-testid={`tag-${n}`}>
              <legend className="sr-only">{tr(`halle.kal.tag.${n}`)}</legend>
              <label className="flex min-h-[var(--tap)] cursor-pointer items-center gap-3">
                <input type="checkbox" className="h-5 w-5 ui-focus" name={`open-${n}`} checked={p.werte[`open-${n}`] === "on"} onChange={(e) => { p.setze(`open-${n}`, e.target.checked ? "on" : ""); if (e.target.checked) { if (!p.werte[`von-${n}`]) p.setze(`von-${n}`, STANDARD_VON); if (!p.werte[`bis-${n}`]) p.setze(`bis-${n}`, STANDARD_BIS); } }} />
                <span className="text-base font-semibold">{tr("halle.kal.geoeffnet", { tag: tr(`halle.kal.tag.${n}`) })}</span>
              </label>
              {p.werte[`open-${n}`] === "on" && ( // Von und Bis erst mit Haken: ein geschlossener Tag zeigt keine Zeiten
                <div className="grid grid-cols-2 gap-3">
                  <Field name={`von-${n}`} label={tr("halle.kal.von")} error={p.fehler[`von-${n}`]} locale={locale}>
                    <input className={FIELD_CONTROL} type="time" step={900} {...p.feld(`von-${n}`)} />
                  </Field>
                  <Field name={`bis-${n}`} label={tr("halle.kal.bis")} error={p.fehler[`bis-${n}`]} locale={locale}>
                    <input className={FIELD_CONTROL} type="time" step={900} {...p.feld(`bis-${n}`)} />
                  </Field>
                </div>
              )}
              {p.werte[`open-${n}`] === "on" && istVorschlag(p.werte[`von-${n}`] ?? "", p.werte[`bis-${n}`] ?? "") && <p className="text-sm text-muted" data-testid={`vorschlag-${n}`}>{tr("halle.kal.vorschlag")}</p>}
            </fieldset>
            {n === 1 && <WerktageTaste p={p} tr={tr} />}
            </Fragment>
          ))}
        </>
      ),
    },
    {
      ...info("preise"),
      titel: tr("halle.onb.preise.titel"),
      kurz: tr("halle.onb.preise.kurz"),
      beschreibung: tr("halle.onb.preise.beschreibung"),
      pruefe: (w) => validateStep("preise", w),
      render: (p) => (
        <>
          <Field name="price60" label={tr("halle.onb.preise.p60")} required hint={tr("halle.onb.preise.p60Hinweis")} error={p.fehler.price60} locale={locale}>
            <input className={FIELD_CONTROL} inputMode="decimal" autoComplete="off" {...p.feld("price60")} />
          </Field>
          <Field name="price90" label={tr("halle.onb.preise.p90")} required hint={tr("halle.onb.preise.p90Hinweis")} error={p.fehler.price90} locale={locale}>
            <input className={FIELD_CONTROL} inputMode="decimal" autoComplete="off" {...p.feld("price90")} />
          </Field>
        </>
      ),
    },
    {
      ...info("zusammenfassung"),
      titel: tr("halle.onb.zusammen.titel"),
      kurz: tr("halle.onb.zusammen.kurz"),
      beschreibung: tr("halle.onb.zusammen.beschreibung"),
      pruefe: (w) => validateStep("zusammenfassung", w),
      render: (p) => <Summary p={p} locale={locale} />,
    },
    {
      ...info("abschluss"),
      titel: tr("halle.onb.abschluss.titel"),
      kurz: tr("halle.onb.abschluss.kurz"),
      beschreibung: tr("halle.onb.abschluss.beschreibung", { prozent }),
      pruefe: (w) => validateStep("abschluss", w),
      render: (p) => (
        <>
          <div className="space-y-2 rounded-[10px] border border-line p-3" data-testid="onboarding-terms">
            <p className="text-xs font-semibold uppercase" data-testid="onboarding-terms-draft">
              {tr("hallen.onboarding.terms.draftNote")}
            </p>
            <p className="text-sm">{tr("hallen.onboarding.terms.entwurf")}</p>
          </div>
          <Check name="terms" label={tr("halle.onb.abschluss.bedingungen")} required p={p} locale={locale} />
        </>
      ),
    },
  ];
}

export function HalleOnboarding({ commissionPercent, abschlussAction, anfangswerte, resubmitVenueId, locale = DEFAULT_LOCALE }: { commissionPercent: number; locale?: Locale; resubmitVenueId?: string | null; abschlussAction: (prev: ActionState, formData: FormData) => Promise<ActionState>; anfangswerte?: Record<string, string> }) {
  const tr = translator(locale);
  return (
    <Assistent
      id={onboardingDraftId(resubmitVenueId)}
      titel={tr("halle.onb.titel")}
      schritte={buildHalleSteps(commissionPercent, locale)}
      anfangswerte={anfangswerte}
      abschlussLabel={tr("halle.onb.senden")}
      locale={locale}
      abschlussAction={abschlussAction}
      erfolg={
        <p data-testid="onboarding-done">
          {tr("halle.onb.erfolgVor")}<Link href="/halle" className="underline">{tr("halle.onb.erfolgLink")}</Link>{tr("halle.onb.erfolgNach")}
        </p>
      }
    />
  );
}
