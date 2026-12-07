import Link from "next/link";
import { DEFAULT_LOCALE, translate, type Locale } from "@/lib/i18n";

// Paket L6b (Halle: Übersicht, Mitarbeiter, Anfragen) im neuen Look (Schalter look_start_enabled, Standard AUS). Reine Darstellung: Kopf. Inhalte, Formulare, Aktionen und Texte der Seiten bleiben unverändert.

export function HalleKopf({ titel, rueckweg, locale = DEFAULT_LOCALE }: { titel: string; rueckweg?: boolean; locale?: Locale }) {
  return (
    <header className="lk-kopf space-y-2" data-testid="halle-kopf">
      {rueckweg && (
        <Link href="/halle" className="lk-textlink inline-flex min-h-11 items-center" data-testid="halle-rueckweg">
          {translate(locale, "halle.anfr.title")}
        </Link>
      )}
      <h1 className="lk-seitentitel lk-anzeige">{titel}</h1>
    </header>
  );
}
