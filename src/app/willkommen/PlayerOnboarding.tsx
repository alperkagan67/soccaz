"use client";

// Spieler-Onboarding "Willkommen" (Vertrag 013 Version 3, Abschnitt 4 Punkt 2, AC-26; Paket 4c "Willkommen entlasten"): die vier Schritte als Inhalt für den Baustein `Assistent`.
// Du (Name, Stadt) -> Alter -> Dein Start (Position, Profil für Gäste ab 18, Einstieg ohne Einladungslink) -> Los geht's (Kurzzeile und Zustimmung). Die Zusammenfassung entfällt.
// Schrittdefinition, Feldnamen und Prüfung stehen in `src/lib/player-onboarding.ts` und laufen am Server genauso (Aktion `completeOnboardingAction`). Diese Datei enthält nur Oberfläche und Texte.
// Das Geburtsdatum wird nie gespeichert (weder im Browser-Entwurf noch in der Datenbank). Die Schritte stehen außerhalb der Komponente (stabile Identität): je eine Liste für beide Oberflächen
// (Auswahlfelder oder Look) und für „mit/ohne Einladungslink“ (ohne Link kommt die Einstiegsweiche dazu).
import type { ReactNode } from "react";
import "@/app/app/turniere/neu/assistent-look.css";
import { LESEHILFE_EN, wk, wkFehler } from "@/lib/i18n-willkommen";
import type { Locale } from "@/lib/i18n";
import { Assistent, type AssistentSchritt, type SchrittProps } from "@/components/ui/Assistent";
import { DateParts } from "@/components/ui/DateParts";
import { Field, FIELD_CONTROL } from "@/components/ui/Field";
import { teileAusIso, unterSechzehn } from "@/lib/date-parts";
import { EINLADUNGSLINK_FEHLER, PLAYER_ONBOARDING_ID, PLAYER_ONBOARDING_STEPS, ROLLEN, ROLLE_FEHLER, validatePlayerStep, type PlayerStepId, zielTurnierAnlegen } from "@/lib/player-onboarding";
import { CITIES, POSITIONS } from "@/lib/validation";
import { GastProfilGruppe } from "./GastProfilGruppe";
import { PositionGruppe, positionBeschriftung } from "./PositionGruppe";
import { RolleGruppe } from "./RolleGruppe";
import { StadtCombobox } from "./StadtCombobox";
import type { ActionState } from "@/lib/validation";

/** Fehler am Geburtsdatum bei erkennbar unter 16 (Weiter bleibt im Schritt; die Regel am Server ist unverändert). */
const UNTER_16_FEHLER = "Socaz ist ab 16. Mit diesem Datum kannst du kein Konto anlegen. Bitte prüfe, ob Tag, Monat und Jahr stimmen.";

const info = (id: PlayerStepId) => PLAYER_ONBOARDING_STEPS.find((s) => s.id === id)!;

/** Häkchen als gesteuertes Feld: der Wert ist "on" oder leer (wie im FormData). */
function Check({ name, label, p, locale, required = false }: { name: string; label: ReactNode; p: SchrittProps; locale: Locale; required?: boolean }) {
  return (
    <Field locale={locale} name={name} label={label} required={required} error={p.fehler[name]}>
      <input type="checkbox" className="h-5 w-5 ui-focus" checked={p.werte[name] === "on"} onChange={(e) => p.setze(name, e.target.checked ? "on" : "")} />
    </Field>
  );
}

/** Kurzzeile statt Zusammenfassung: Name · Stadt · Position · „Geburtsdatum eingegeben“, mit „Ändern“ zurück zum ersten Schritt. Das Geburtsdatum selbst steht nie im Klartext. */
function Kurzzeile({ p, locale }: { p: SchrittProps; locale: Locale }) {
  const w = p.werte;
  const teile = [w.name, w.city, w.position ? wk(locale, positionBeschriftung(w.position)) : "", w.birthDate ? wk(locale, "Geburtsdatum eingegeben") : ""].filter(Boolean);
  return (
    <div className="space-y-1" data-testid="onboarding-kurz">
      {w.einladungTeam ? (
        <p className="text-sm font-semibold" data-testid="onboarding-team">
          {wk(locale, "Du trittst {team} bei.", { team: w.einladungTeam })}
        </p>
      ) : null}
      <p className="flex flex-wrap items-center gap-x-2 text-sm">
        <span data-testid="onboarding-kurz-text">{teile.join(" · ")}</span>
        {p.geheZu ? (
          <button type="button" className="inline-flex min-h-11 items-center px-2 text-sm underline ui-focus" onClick={() => p.geheZu?.("spieler")} data-testid="onboarding-aendern">
            {wk(locale, "Ändern")}
          </button>
        ) : null}
      </p>
      {!w.birthDate ? (
        <p className="text-sm font-medium" role="note" data-testid="summary-birthdate-missing">
          {wk(locale, "Das Geburtsdatum wird nicht im Entwurf gespeichert. Bitte gehe mit „Zurück“ zum Schritt „Alter“ und gib es erneut ein.")}
        </p>
      ) : null}
    </div>
  );
}

/** Die vier Schritte. `look` (neuer Look, Schalter look_start_enabled): Stadt als Auswahlfeld mit Suche, Position und Wahlen als Knöpfe; sonst Auswahlfelder. `hatEinladung`: das Ziel ist schon eine Einladung, die Einstiegsweiche entfällt. */
export function buildPlayerSteps(look = false, hatEinladung = false, locale: Locale = "de"): readonly AssistentSchritt[] {
  const t = (text: string) => wk(locale, text);
  return [
    {
      ...info("spieler"),
      titel: t("Du"),
      beschreibung: t("Wie sollen wir dich nennen, und wo spielst du?"),
      pruefe: (w) => wkFehler(locale, validatePlayerStep("spieler", w) as Record<string, string>),
      render: (p) => (
        <>
          {zielTurnierAnlegen(p.werte.nextBasis) ? (
            <p className={look ? "lk-text" : "text-sm text-muted"} data-testid="zurueck-zum-turnier">
              {t("Danach geht es zurück zum Turnier.")}
            </p>
          ) : null}
          <Field locale={locale} name="name" label={t("Anzeigename")} required error={p.fehler.name}>
            <input className={FIELD_CONTROL} maxLength={40} autoComplete="nickname" {...p.feld("name")} />
          </Field>
          {look ? (
            <StadtCombobox p={p} staedte={CITIES} locale={locale} />
          ) : (
            <Field locale={locale} name="city" label={t("Stadt")} required error={p.fehler.city}>
              <select className={FIELD_CONTROL} {...p.feld("city")}>
                <option value="">{t("Bitte wählen")}</option>
                {CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c === "Andere (NRW)" && locale === "en" ? "Other (NRW)" : c}
                  </option>
                ))}
              </select>
            </Field>
          )}
        </>
      ),
    },
    {
      ...info("alter"),
      titel: t("Alter"),
      beschreibung: t("Socaz ist ab 16."),
      // Erkennbar unter 16: schon im Schritt "Alter" stoppen (klarer Text am Feld statt später die Ablehnung). Der Server und seine Regel bleiben unverändert (Absicherung beim Abschluss).
      pruefe: (w) => {
        const fehler = validatePlayerStep("alter", w);
        if (Object.keys(fehler).length > 0) return wkFehler(locale, fehler as Record<string, string>);
        return unterSechzehn(teileAusIso(w.birthDate ?? "")) ? { birthDate: t(UNTER_16_FEHLER) } : fehler;
      },
      render: (p) => (
        // Drei Felder (Tag, Monat, Jahr) statt eines nativen Datumsfelds (Backlog 347); der Fokus springt nach der vollständigen Eingabe zum nächsten Feld; nach außen bleibt der Wert "JJJJ-MM-TT".
        <DateParts
          locale={locale}
          value={p.werte.birthDate ?? ""}
          onChangeAction={(iso) => p.setze("birthDate", iso)}
          error={p.fehler.birthDate}
          hint={t("Format: Tag.Monat.Jahr, zum Beispiel 15.03.1990. Das Datum wird nur zur Prüfung verwendet und nicht gespeichert. Lädst du die Seite neu, fängst du von vorn an.")}
        />
      ),
    },
    {
      ...info("start"),
      titel: t("Dein Start"),
      beschreibung: t(hatEinladung ? "Auf welcher Position spielst du am liebsten?" : "Auf welcher Position spielst du am liebsten, und wie möchtest du starten?"),
      // Position und Profil für Gäste prüft die gemeinsame Quelle (Server und Oberfläche gleich); die Einstiegsweiche ist reine Oberfläche (nicht am Nutzer gespeichert)
      pruefe: (w) => {
        const fehler: Record<string, string> = { ...validatePlayerStep("start", w) };
        if (!hatEinladung) {
          if (!(ROLLEN as readonly string[]).includes(w.rolle ?? "")) fehler.rolle = ROLLE_FEHLER;
          else if (w.rolle === "eingeladen" && !(w.einladungToken ?? "")) fehler.einladungslink = EINLADUNGSLINK_FEHLER;
        }
        return wkFehler(locale, fehler);
      },
      render: (p) => (
        <div className="grid gap-8">
          {look ? (
            <PositionGruppe p={p} locale={locale} />
          ) : (
            <Field locale={locale} name="position" label={t("Position")} required error={p.fehler.position}>
              <select className={FIELD_CONTROL} {...p.feld("position")}>
                <option value="">{t("Bitte wählen")}</option>
                {POSITIONS.map((pos) => (
                  <option key={pos} value={pos}>
                    {locale === "en" ? wk(locale, pos) : pos}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <GastProfilGruppe p={p} look={look} locale={locale} />
          {hatEinladung ? null : <RolleGruppe p={p} look={look} locale={locale} />}
        </div>
      ),
    },
    {
      ...info("abschluss"),
      titel: t("Los geht's"),
      beschreibung: t("Noch eine Bestätigung, dann kannst du loslegen."),
      pruefe: (w) => wkFehler(locale, validatePlayerStep("abschluss", w) as Record<string, string>),
      render: (p) => (
        <div className="space-y-4">
          <Kurzzeile p={p} locale={locale} />
          <Check name="terms" label={t("Ich akzeptiere die Datenschutzerklärung und die Hausordnung.")} required p={p} locale={locale} />
          {locale === "en" ? <p className="text-sm text-muted">{LESEHILFE_EN}</p> : null}
        </div>
      ),
    },
  ];
}

const STEPS = buildPlayerSteps();
const STEPS_EINLADUNG = buildPlayerSteps(false, true);
const STEPS_LOOK = buildPlayerSteps(true);
const STEPS_LOOK_EINLADUNG = buildPlayerSteps(true, true); // stabile Identität: alle vier Listen stehen außerhalb der Komponente
const STEPS_EN = [[buildPlayerSteps(false, false, "en"), buildPlayerSteps(false, true, "en")], [buildPlayerSteps(true, false, "en"), buildPlayerSteps(true, true, "en")]]; // [look][hatEinladung]

/**
 * `userId`: Teil des Entwurfsschlüssels, damit auf einem geteilten Gerät ein zweiter Nutzer den Entwurf (Name, Stadt, Position) des ersten nie sieht oder als Anzeigename übernimmt.
 * `hatEinladung`: `next` führt auf eine Einladung (Link oder Absicht): dann entfällt die Einstiegsweiche.
 */
export function PlayerOnboarding({ defaultName, next, userId, abschlussAction, look = false, klasse = "", hatEinladung = false, einladungTeam = "", locale = "de" }: { locale?: Locale; defaultName: string; next: string; userId: string; abschlussAction: (prev: ActionState, formData: FormData) => Promise<ActionState>; look?: boolean; klasse?: string; hatEinladung?: boolean; einladungTeam?: string }) {
  const schritte = locale === "en" ? STEPS_EN[Number(look)][Number(hatEinladung)] : look ? (hatEinladung ? STEPS_LOOK_EINLADUNG : STEPS_LOOK) : hatEinladung ? STEPS_EINLADUNG : STEPS;
  // Meldungen der Server-Aktion in der gewählten Sprache (die Aktion selbst bleibt unverändert)
  const aktion =
    locale === "de"
      ? abschlussAction
      : async (prev: ActionState, formData: FormData): Promise<ActionState> => {
          const r = await abschlussAction(prev, formData);
          if (!r) return r;
          return { ...r, ...(r.error ? { error: wk(locale, r.error) } : {}), ...(r.fieldErrors ? { fieldErrors: wkFehler(locale, r.fieldErrors as Record<string, string>) } : {}) };
        };
  return (
    <Assistent
      id={`${PLAYER_ONBOARDING_ID}:${userId}`}
      titel={wk(locale, "Willkommen")}
      locale={locale}
      schritte={schritte}
      anfangswerte={{ name: defaultName, next, nextBasis: next, einladungTeam }}
      abschlussLabel={wk(locale, "Los geht's")}
      abschlussAction={aktion}
      erfolg={<p data-testid="onboarding-done">{wk(locale, "Willkommen bei Socaz! Du wirst weitergeleitet.")}</p>}
      {...(look ? { look: true, klasse } : {})}
    />
  );
}
