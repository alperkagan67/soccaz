import Link from "next/link";
import type { ReactNode } from "react";

export type LookStatusTon = "ok" | "warn" | "danger" | "info" | "neutral";
const SYMBOL: Record<LookStatusTon, string> = { ok: "✓", warn: "▲", danger: "✕", info: "i", neutral: "•" };

/** Zustand als Symbol plus Wort plus Farbe (nie nur Farbe), wie StatusBadge, im Look. */
export function LookStatus({ ton, label }: { ton: LookStatusTon; label: string }) {
  return (
    <span className="lk-status" data-status={ton}>
      <span aria-hidden>{SYMBOL[ton]}</span>
      <span>{label}</span>
    </span>
  );
}

/** Seitenkopf: Titel (h1), Zusatzangabe, „Dein Stand“ als Spielerkarte mit der EINEN Hauptaktion darin (nie als feste Leiste: sie würde Inhalt verdecken). */
export function LookKopf({ titel, meta, stand, aktion, standLabel = "Dein Stand" }: { titel: string; meta?: string; stand?: ReactNode; standLabel?: string; aktion?: { label: string; href: string } }) {
  return (
    <header className="lk-kopf space-y-3">
      <div className="space-y-1">
        <h1 className="lk-seitentitel lk-anzeige">{titel}</h1>
        {meta ? <p className="lk-text">{meta}</p> : null}
      </div>
      {stand || aktion ? (
        <section aria-label={standLabel} data-testid="page-stand" className={aktion ? "lk-karte lk-stand lk-stand-haupt space-y-3" : "lk-karte lk-stand space-y-3"}>
          {stand}
          {aktion ? (
            <div data-testid="page-action">
              <Link href={aktion.href} className="lk-btn lk-btn-haupt">{aktion.label}</Link>
            </div>
          ) : null}
        </section>
      ) : null}
    </header>
  );
}

/** Zeile als Linkkarte (Spiel, Team, Turnier): Name, Zusatz und Zustand. */
export function LookZeile({ href, titel, meta, status, testId }: { href: string; titel: ReactNode; meta?: ReactNode; status?: ReactNode; testId?: string }) {
  return (
    <Link href={href} className="lk-karte lk-karte-link lk-zeile" data-testid={testId}>
      <span className="min-w-0 flex-1 basis-48">
        <span className="lk-zeile-name">{titel}</span>
        {meta ? <span className="lk-zeile-meta">{meta}</span> : null}
      </span>
      {status}
    </Link>
  );
}

export type LookMeldungArt = "empty" | "error";

/** Leer- und Fehlerzustand als Karte: Titel, ein Satz Grund, genau eine nächste Handlung. Fehler sind `role="alert"`, leere Zustände `role="status"`. */
export function LookMeldung({ art, titel, grund, aktion, testId, ueberschrift = false }: { art: LookMeldungArt; titel: string; grund: string; aktion?: { label: string; href: string }; testId?: string; ueberschrift?: boolean }) {
  const Titel = ueberschrift ? "h1" : "p"; // trägt die Meldung die ganze Seite (Einladung ungültig), ist ihr Titel die Überschrift der Seite
  if (art === "empty") {
    return (
      <section role="status" data-kind="empty" className="lk-karte lk-meldung lk-leer lk-leer-meldung" data-testid={testId}>
        <span className="lk-leer-zahl lk-anzeige" aria-hidden>0</span>
        <div className="lk-leer-inhalt">
          <Titel className="lk-titel">{titel}</Titel>
          <p className="lk-text">{grund}</p>
          {aktion ? (
            <div className="lk-reihe">
              <Link href={aktion.href} className="lk-btn lk-btn-leise lk-btn-klein">{aktion.label}</Link>
            </div>
          ) : null}
        </div>
      </section>
    );
  }
  return (
    <section role={art === "error" ? "alert" : "status"} data-kind={art} className="lk-karte lk-meldung lk-meldung-fehler space-y-3" data-testid={testId}>
      <div className="lk-meldung-kopf">
        <span aria-hidden className="lk-meldung-symbol">✕</span>
        <div className="min-w-0">
          <Titel className="lk-titel">{titel}</Titel>
          <p className="lk-text">{grund}</p>
        </div>
      </div>
      {aktion ? (
        <div className="lk-reihe">
          <Link href={aktion.href} className="lk-btn lk-btn-leise lk-btn-klein">{aktion.label}</Link>
        </div>
      ) : null}
    </section>
  );
}

/** Schnellzugriff-Kachel. */
export function LookKachel({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="lk-karte lk-karte-link lk-kachel">
      {children}
    </Link>
  );
}
