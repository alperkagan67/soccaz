"use client";

import { ActionButton } from "@/components/ActionButton";
import { finalConfirmAction } from "@/server/actions";
import { ZP, finalConfirmHinweis } from "@/lib/zahlungspflicht-texte";

// Gesperrt sieht gesperrt aus; gleiche Klassen wie beim Bereit-Knopf (LobbyClient) und in CardForm.
const GESPERRT = "disabled:!bg-transparent disabled:!text-muted disabled:!border-dashed disabled:!border-[var(--control-line)] disabled:!cursor-not-allowed disabled:!filter-none";

export type FinalTeam = { id: string; name: string; confirmed: boolean; ready: number; paid: number; total: number; complete: boolean };
/** Zum Schluss bestätigt jeder Captain, dass sein Team komplett bereit und bezahlt ist; bestätigen beide, öffnet sich die Spielübersicht. Die Hauptaktion steht oben, Team-Zeilen und Erklärung darunter (Impeccable Lauf 2, P1-2). */
export function FinalConfirm({ matchId, teams, myTeamId, paymentsOn, minPlayers, payable, amountText, primary = false, priceOpen = false, sperre = null, einladenHref = null }: { primary?: boolean; priceOpen?: boolean; /** Grund, warum die Aktion ablehnen würde (server/lobby.ts), sonst null. */ sperre?: string | null; /** Anker zum Einladen-Block, wenn zu wenige Spieler in der Lobby sind */ einladenHref?: string | null; matchId: string; teams: FinalTeam[]; myTeamId: string | null; paymentsOn: boolean; minPlayers: number; payable: boolean; amountText: string | null }) {
  const mine = teams.find((t) => t.id === myTeamId);
  // Backlog 357/364: würde der Server ablehnen, ist der Knopf gesperrt und nennt genau EINEN Grund (die Entscheidung trifft server/lobby.ts, nicht diese Komponente)
  const grund = sperre;
  const knopfKlasse = `btn ${primary && !grund ? "btn-primary" : "btn-ghost"} w-full ${grund ? GESPERRT : "disabled:opacity-60"}`; // ohne Grund ist der Knopf nur beim Absenden kurz gesperrt
  return (
    <section className="card space-y-3 border-accent/60" aria-label={payable ? ZP.finalHeading : ZP.finalHeadingFree} data-testid="final-confirm">
      <div>
        <h2 className="font-semibold">{payable ? ZP.finalHeading : ZP.finalHeadingFree}</h2>
      </div>
      {/* ENTWURF, Rechtsprüfung (Rechtsliste, Button-Lösung § 312j BGB): Formel und Hinweiszeile NUR bei einer Zahlungspflicht (Kartenmodell, Preis > 0); sonst der bisherige Text ohne Zusage. Texte: src/lib/zahlungspflicht-texte.ts */}
      {mine && !mine.confirmed && priceOpen && (
        <p className="text-sm text-muted" data-testid="final-confirm-price-open">
          {ZP.finalPriceOpen}
        </p>
      )}
      {mine && !mine.confirmed && !priceOpen && (
        <div className="space-y-1">
          {grund ? (
            <button type="button" className={knopfKlasse} disabled aria-describedby="final-confirm-grund">{payable ? ZP.finalConfirm : ZP.finalConfirmFree}</button>
          ) : (
            <ActionButton action={finalConfirmAction.bind(null, matchId)} label={payable ? ZP.finalConfirm : ZP.finalConfirmFree} className={knopfKlasse} />
          )}
          {payable && <p className="text-sm text-muted" data-testid="final-confirm-pay-note">{finalConfirmHinweis(amountText)}</p>}
          {grund && <p id="final-confirm-grund" className="text-sm text-muted">{grund}</p>}
          {einladenHref && <a href={einladenHref} className={`btn ${primary ? "btn-primary" : "btn-ghost"} w-full`} data-testid="final-confirm-einladen">Spieler einladen</a>}
        </div>
      )}
      {mine?.confirmed && <p className="text-sm text-accent-fg">{teams.every((t) => t.confirmed) ? "Beide Captains haben bestätigt. Wir warten auf den Abschluss." : "Du hast bestätigt. Wir warten auf den Captain des anderen Teams."}</p>}
      <div className="grid gap-x-4 divide-y divide-line sm:grid-cols-2 sm:divide-y-0">
        {teams.map((t) => (
          <div key={t.id} className="py-2 text-sm" data-testid="final-team" data-confirmed={t.confirmed}>
            <p className="font-semibold">{t.name}</p>
            <p className={t.confirmed ? "text-accent-fg" : "text-muted"}>{t.confirmed ? "✓ Captain hat bestätigt" : "Captain hat noch nicht bestätigt"}</p>
            <p className="text-sm text-muted">
              {t.ready} von {t.total} bereit{paymentsOn ? `, ${t.paid} bezahlt` : ""}
            </p>
          </div>
        ))}
      </div>
      <p className="text-sm text-muted">
        Wenn alle in deinem Team {paymentsOn ? "bezahlt haben und " : ""}bereit sind (mindestens {minPlayers} Spieler), bestätigt der Captain zum Schluss. Haben beide Captains bestätigt, öffnet sich die Spielübersicht mit allen Infos.
      </p>
    </section>
  );
}
