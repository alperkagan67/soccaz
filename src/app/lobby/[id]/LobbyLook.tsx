import Link from "next/link";
import type { ReactNode } from "react";
import { LookStatus, type LookStatusTon } from "@/components/look/LookBausteine";

// Paket L3: Kopf und „Dein Stand“ der Lobby im neuen Look (Schalter look_start_enabled, Standard AUS). Reine Darstellung: alle Texte, Zustände und Aktionen kommen aus der Seite (dieselben wie bisher),
// hier wird nichts geladen und nichts entschieden. Die Panels darunter (Herausforderung, Termin, Veto, Karte, Bereit …) bleiben unverändert; sie sind über die Hülle dunkel und über das Look-CSS ruhiger.

export const STATUS_TON_LOBBY: Record<string, LookStatusTon> = { offen: "info", bestaetigt: "ok", vorbei: "neutral", abgesagt: "danger", gespielt: "neutral", strittig: "warn" }; // Phasen (src/lib/lobby-phase.ts)

export function LobbyKopf({
  nummer,
  live,
  heim,
  gast,
  meta,
  status,
  statusTon,
}: {
  nummer: string;
  live: ReactNode;
  heim: string;
  gast: string;
  meta: ReactNode;
  status: string;
  statusTon: LookStatusTon;
}) {
  return (
    <header className="lk-kopf space-y-3" data-testid="lobby-kopf">
      <div className="flex items-center justify-between gap-3">
        <p className="lk-text" data-testid="game-number">{nummer}</p>
        {live}
      </div>
      <h1 className="lk-seitentitel lk-anzeige lk-lobby-titel" aria-label={`${heim} gegen ${gast}`}>
        <span>{heim}</span>
        <span className="lk-vs" aria-hidden>VS.</span>
        <span>{gast}</span>
      </h1>
      <section aria-label="Stand des Spiels" className="lk-karte lk-stand space-y-3" data-testid="lobby-kopf-stand">
        <div className="lk-reihe">
          <span data-testid="match-status"><LookStatus ton={statusTon} label={status} /></span>
        </div>
        <p className="lk-text lk-lobby-meta">{meta}</p>
      </section>
    </header>
  );
}

/** Backlog 546: Spielstärke und „Was ist das?“ stehen im Look unter dem Handlungsbereich, damit die Hauptaktion am Handy über der unteren Leiste bleibt. */
export function LobbyHinweise({ chance, erklaerung }: { chance?: string; erklaerung: ReactNode }) {
  return (
    <div className="space-y-1" data-testid="lobby-hinweise">
      {chance ? <p className="lk-text" data-testid="win-chance">{chance}</p> : null}
      {erklaerung}
    </div>
  );
}

/** „Dein Stand“: Stand-Text und höchstens EINE Hauptaktion (Anmelden oder Zur Spielseite); die Aktionen der Panels stehen darunter wie bisher. */
export function LobbyStand({ aktion, text, anmeldenHref, spielHref, uebersichtHref }: { aktion: string | null; text: string; anmeldenHref: string; spielHref: string; uebersichtHref?: string }) {
  const haupt =
    aktion === "anmelden" ? { label: "Anmelden", href: anmeldenHref, testId: "lobby-stand-anmelden" } : aktion === "spielort" ? { label: "Spielort festlegen", href: "#spielort", testId: "lobby-stand-spielort" } : aktion === "spielseite" ? { label: "Zur Spielseite", href: spielHref, testId: undefined } : null;
  return (
    <section aria-label="Dein Stand" className={`lk-karte lk-stand space-y-3${haupt ? " lk-stand-haupt" : ""}`} data-testid="lobby-stand" data-aktion={aktion ?? "keine"}>
      <h2 className="lk-abschnitt">Dein Stand</h2>
      <p className="lk-text lk-lobby-standtext" data-testid="lobby-stand-text">{text}</p>
      {haupt ? (
        <div>
          <Link href={haupt.href} className="lk-btn lk-btn-haupt" data-testid={haupt.testId}>{haupt.label}</Link>
        </div>
      ) : null}
      {uebersichtHref ? (
        <div className="lk-textlinks">
          <Link href={uebersichtHref} className="lk-textlink" data-testid="to-overview">Zur Spielübersicht</Link>
        </div>
      ) : null}
    </section>
  );
}
