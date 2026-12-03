"use client";

// Willkommen, Schritt „Dein Start“: soll das Profil auch für Gäste (ohne Anmeldung) sichtbar sein? Zwei Wahlmöglichkeiten, NICHTS vorausgewählt, ein Klick, Pflichtfeld, nur ab 18 (istVolljaehrig,
// dieselbe Funktion wie am Server; deshalb steht das Alter VOR diesem Schritt). Darunter keine Wahl, nur ein Hinweis ohne Altersangabe; die Sichtbarkeit für Gäste ist dann fest aus. Das Alter wird nie gespeichert.
// Logik und Feldname (gastProfil) kommen aus src/lib/player-onboarding.ts und src/lib/profil-gast.ts (Teil A); hier steht nur die Oberfläche.
import type { SchrittProps } from "@/components/ui/Assistent";
import { istVolljaehrig } from "@/lib/age";
import { GAST_PROFIL_FELD } from "@/lib/player-onboarding";
import { GAST_SICHT_TEXT } from "@/lib/profil-gast";
import { WahlGruppe, type WahlOption } from "./WahlGruppe";

export const GAST_PROFIL_OPTIONEN: readonly WahlOption[] = [
  ["ja", "Ja, auch ohne Anmeldung sichtbar"],
  ["nein", "Nein, nur für angemeldete Mitglieder"],
];

export function GastProfilGruppe({ p, look }: { p: SchrittProps; look: boolean }) {
  if (!istVolljaehrig(p.werte.birthDate)) {
    return (
      <p className="text-sm" role="note" data-testid="gast-profil-fest-aus">
        Dein Profil ist für angemeldete Mitglieder sichtbar, nicht für Gäste ohne Anmeldung. Hier musst du nichts wählen.
      </p>
    );
  }
  return (
    <WahlGruppe
      name={GAST_PROFIL_FELD}
      legende="Soll dein Profil auch für Gäste sichtbar sein?"
      hinweis={<>Gäste sind Besucher ohne Anmeldung. Sie sehen dann {GAST_SICHT_TEXT}. Du kannst das jederzeit in den Einstellungen ändern.</>}
      optionen={GAST_PROFIL_OPTIONEN}
      wert={p.werte[GAST_PROFIL_FELD] ?? ""}
      onWahl={(w) => p.setze(GAST_PROFIL_FELD, w)}
      fehler={p.fehler[GAST_PROFIL_FELD]}
      look={look}
      breit
    />
  );
}
