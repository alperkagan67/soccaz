import Link from "next/link";

// Paket L6b (Halle: Übersicht, Mitarbeiter, Anfragen) im neuen Look (Schalter look_start_enabled, Standard AUS). Reine Darstellung: Kopf. Inhalte, Formulare, Aktionen und Texte der Seiten bleiben unverändert.

export function HalleKopf({ titel, rueckweg }: { titel: string; rueckweg?: boolean }) {
  return (
    <header className="lk-kopf space-y-2" data-testid="halle-kopf">
      {rueckweg && (
        <Link href="/halle" className="lk-textlink inline-flex min-h-11 items-center" data-testid="halle-rueckweg">
          Meine Halle
        </Link>
      )}
      <h1 className="lk-seitentitel lk-anzeige">{titel}</h1>
    </header>
  );
}
