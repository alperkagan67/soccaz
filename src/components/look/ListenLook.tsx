import Link from "next/link";
import type { ReactNode } from "react";

// Paket L4c: Listenseiten (Spieler, Teams, Livescore) im neuen Look (Schalter look_start_enabled, Standard AUS). Reine Darstellung: Kopf und Zeilen-Rahmen. Suche, Zeileninhalt und Daten kommen unverändert aus den Seiten.

export function ListenKopf({ titel, lead, extra }: { titel: string; lead?: string; extra?: ReactNode }) {
  return (
    <header className="lk-kopf space-y-2" data-testid="listen-kopf">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="lk-seitentitel lk-anzeige">{titel}</h1>
        {extra}
      </div>
      {lead && <p className="lk-text">{lead}</p>}
    </header>
  );
}

/** Nur der Seitentitel (für Seiten, deren Kopf noch ein Formular enthält). */
export function ListenTitel({ titel }: { titel: string }) {
  return (
    <h1 className="lk-seitentitel lk-anzeige" data-testid="listen-kopf">
      {titel}
    </h1>
  );
}

/** Eine Listenzeile als Karte; mit `href` als Link (ganze Zeile tippbar), sonst als Block. */
export function ListenZeile({ href, children }: { href?: string | null; children: ReactNode }) {
  const klasse = "lk-karte lk-zeile flex items-center justify-between gap-3";
  return href ? (
    <Link href={href} className={`${klasse} lk-karte-link`}>
      {children}
    </Link>
  ) : (
    <div className={klasse}>{children}</div>
  );
}
