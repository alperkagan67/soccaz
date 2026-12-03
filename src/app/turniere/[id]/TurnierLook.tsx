import Link from "next/link";
import type { ReactNode } from "react";
import { LookStatus, type LookStatusTon } from "@/components/look/LookBausteine";

// Paket 5b-2a: Kopf der Turnierseite im neuen Look (Schalter look_start_enabled, Standard AUS). Reine Darstellung: alle Texte und Zustände kommen aus der Seite (dieselben wie bisher), hier wird nichts geladen
// und nichts entschieden. Aufbau wie der Teamkopf: Titel, Zusatzzeilen, Stand-Karte mit Status, Sieger und EINER Hauptaktion je Rolle.

export const STATUS_TON: Record<"registration" | "payment" | "running" | "finished" | "cancelled", LookStatusTon> = {
  registration: "info",
  payment: "warn",
  running: "ok",
  finished: "neutral",
  cancelled: "danger",
};

export function TurnierKopf({
  name,
  zeile1,
  zeile2,
  status,
  statusTon,
  sieger,
  abgesagt,
  aktion,
  weitere,
  extra,
}: {
  name: string;
  zeile1: string;
  zeile2: string;
  status: string;
  statusTon: LookStatusTon;
  sieger?: ReactNode;
  abgesagt?: boolean;
  /** DIE Hauptaktion dieser Rolle (höchstens eine). */
  aktion?: { label: string; href: string };
  /** Sekundäre Textlinks. */
  weitere?: { label: string; href: string }[];
  /** Anmeldeformular oder Team-Hinweis der Seite: dann ist DIES die Aktion (keine zweite Hauptaktion). */
  extra?: ReactNode;
}) {
  return (
    <header className="lk-kopf space-y-3" data-testid="turnier-kopf">
      <div className="space-y-1">
        <h1 className="lk-seitentitel lk-anzeige" data-testid="tournament-name">{name}</h1>
        <p className="lk-text">{zeile1}</p>
      </div>
      <section aria-label="Stand des Turniers" data-testid="page-stand" className={`lk-karte lk-stand space-y-3${aktion || extra ? " lk-stand-haupt" : ""}`}>
        <div className="lk-reihe">
          <LookStatus ton={statusTon} label={status} />
        </div>
        <p className="lk-text" data-testid="tournament-meta">{zeile2}</p>
        {sieger ? <p className="lk-text lk-sieger" data-testid="winner">{sieger}</p> : null}
        {abgesagt ? <p className="lk-text" data-testid="cancelled-note">Dieses Turnier wurde abgesagt.</p> : null}
        {aktion ? (
          <div data-testid="page-action">
            <Link href={aktion.href} className="lk-btn lk-btn-haupt">{aktion.label}</Link>
          </div>
        ) : null}
        {extra ? <div data-testid="turnier-extra">{extra}</div> : null}
        {weitere && weitere.length > 0 ? (
          <div className="lk-textlinks">
            {weitere.map((w) => (
              <Link key={w.href + w.label} href={w.href} className="lk-textlink">{w.label}</Link>
            ))}
          </div>
        ) : null}
      </section>
    </header>
  );
}
