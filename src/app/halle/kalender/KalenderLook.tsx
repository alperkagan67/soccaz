import Link from "next/link";
import type { ReactNode } from "react";
import { DEFAULT_LOCALE, translator, type Locale } from "@/lib/i18n";

// Paket L6 (Halle, Kalender): Öffnungszeiten und Sperrzeiten im neuen Look (Schalter look_start_enabled, Standard AUS). Reine Darstellung: Texte, Formulare und Server-Aktionen kommen unverändert aus der Seite
// und werden hier nur gerahmt. Hier wird nichts geladen und nichts entschieden.

export function KalenderKopf({ locale = DEFAULT_LOCALE }: { locale?: Locale }) {
  const tr = translator(locale);
  return (
    <header className="lk-kopf space-y-2" data-testid="kalender-kopf">
      <Link href="/halle" className="lk-textlink inline-flex min-h-11 items-center" data-testid="kalender-rueckweg">{tr("halle.kal.zurueck")}</Link>
      <h1 className="lk-seitentitel lk-anzeige">{tr("halle.kal.titel")}</h1>
    </header>
  );
}

/** Eine Halle: Name als Titel, darunter ihre Abschnitte als Karten. */
export function KalenderHalle({ name, testId, children }: { name: string; testId: string; children: ReactNode }) {
  return (
    <div className="space-y-3" data-testid={testId}>
      <h2 className="lk-abschnitt">{name}</h2>
      {children}
    </div>
  );
}

export function KalenderAbschnitt({ titel, children }: { titel: string; children: ReactNode }) {
  return (
    <section className="lk-karte lk-halle-abschnitt space-y-3" aria-label={titel}>
      <h3 className="lk-abschnitt lk-einst-titel">{titel}</h3>
      {children}
    </section>
  );
}
