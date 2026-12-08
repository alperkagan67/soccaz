"use client";

// Willkommen, Schritt „Dein Start“: wer darf dein Profil sehen? Nichts vorausgewählt, ein Klick, Pflichtfeld (Nutzerentscheid 2026-12-04: neue Profile sind standardmäßig privat). Drei Antworten: „Nein, nur ich“, „Angemeldete Mitglieder“
// und nur ab 18 „Auch Gäste ohne Anmeldung“ (istVolljaehrig, dieselbe Funktion wie am Server; deshalb steht das Alter VOR diesem Schritt). Der Name bleibt in Teams, Lobbys und Ergebnissen immer sichtbar. Das Alter wird nie gespeichert.
// Logik und Feldname (gastProfil) kommen aus src/lib/player-onboarding.ts und src/lib/profil-gast.ts; hier steht nur die Oberfläche.
import type { SchrittProps } from "@/components/ui/Assistent";
import { istVolljaehrig } from "@/lib/age";
import { GAST_PROFIL_FELD } from "@/lib/player-onboarding";
import { GAST_SICHT_TEXT } from "@/lib/profil-gast";
import { WahlGruppe, type WahlOption } from "./WahlGruppe";
import { LESEHILFE_EN, wk } from "@/lib/i18n-willkommen";
import type { Locale } from "@/lib/i18n";

export const PROFIL_SICHT_OPTIONEN: readonly WahlOption[] = [
  ["privat", "Nein, nur ich"],
  ["mitglieder", "Angemeldete Mitglieder"],
];
/** Nur ab 18. */
export const PROFIL_SICHT_GAST: WahlOption = ["gast", "Auch Gäste ohne Anmeldung"];

export function GastProfilGruppe({ p, look, locale = "de" }: { p: SchrittProps; look: boolean; locale?: Locale }) {
  const erwachsen = istVolljaehrig(p.werte.birthDate);
  return (
    <WahlGruppe
      name={GAST_PROFIL_FELD}
      locale={locale}
      legende={wk(locale, "Wer darf dein Profil sehen?")}
      hinweis={
        <>
          {wk(locale, "Dein Name steht in Teams, Lobbys und Ergebnissen immer. Mitglieder sehen mit Freigabe zusätzlich Statistik, Abzeichen und Teams")}
          {erwachsen ? <>{wk(locale, "; Gäste (Besucher ohne Anmeldung) dann {was}", { was: wk(locale, GAST_SICHT_TEXT) })}</> : null}.{erwachsen ? null : <> {wk(locale, "Du bist unter 18: Dein Profil ist nicht für Gäste sichtbar und du erscheinst nicht in den Ranglisten.")}</>} {wk(locale, "Du kannst das jederzeit in den Einstellungen ändern.")}
          {locale === "en" ? <> {LESEHILFE_EN}</> : null}
        </>
      }
      optionen={(erwachsen ? [...PROFIL_SICHT_OPTIONEN, PROFIL_SICHT_GAST] : PROFIL_SICHT_OPTIONEN).map(([w, b]) => [w, wk(locale, b)] as const)}
      wert={p.werte[GAST_PROFIL_FELD] ?? ""}
      onWahl={(w) => p.setze(GAST_PROFIL_FELD, w)}
      fehler={p.fehler[GAST_PROFIL_FELD]}
      look={look}
      breit
    />
  );
}
