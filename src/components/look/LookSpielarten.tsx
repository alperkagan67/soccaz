import Link from "next/link";
import type { Translator } from "@/lib/i18n";

/** Die Spielarten als große Karten im Look. Die Hauptaktion der Seite steht im Kopf; hier sind alle Wege ruhig. Wortlaut und Test-IDs wie in GameModes. */
export function LookSpielarten({ signedIn, aus, nurTurnier = false, t }: { signedIn: boolean; aus: boolean; nurTurnier?: boolean; t?: Translator }) {
  const turnier =
    nurTurnier && t
      ? { section: t("modes.turnier.heading"), heading: t("modes.turnier.heading"), title: t("modes.turnier.title"), text: t("modes.turnier.text"), view: t("modes.turnier.view"), host: t("modes.turnier.host") }
      : {
          section: "Spielarten",
          heading: "Was möchtest du spielen?",
          title: "Turnier",
          text: `Mehrere Teams, K.-o.-System${aus ? "" : ", Eintritt pro Spieler"}. Turniere sind privat und laufen über einen Einladungslink des Veranstalters.`,
          view: "Turniere ansehen",
          host: "Turnier veranstalten",
        };
  return (
    <section className="space-y-3" aria-label={turnier.section} data-testid="game-modes">
      <h2 className="lk-abschnitt">{turnier.heading}</h2>
      <div className={nurTurnier ? "lk-raster" : "lk-raster lk-raster-3"}>
        {!nurTurnier && (
          <>
            <div className="lk-karte space-y-3" data-testid="mode-team">
              <h3 className="lk-titel">Teamspiel</h3>
              <p className="lk-text">Dein Team gegen ein anderes Team. Der Captain öffnet eine Lobby, die für alle sichtbar ist, ein anderes Team tritt an.</p>
              <div className="lk-reihe">
                <Link href="/matchmaking" className="lk-btn lk-btn-leise lk-btn-klein">Lobby aufmachen</Link>
                <Link href="/suche" className="lk-btn lk-btn-leise lk-btn-klein">Offene Lobbys ansehen</Link>
              </div>
            </div>
            <div className="lk-karte space-y-3" data-testid="mode-private">
              <h3 className="lk-titel">Privatspiel</h3>
              <p className="lk-text">Für deine Freundesgruppe: nicht öffentlich, nur per Einladungslink, ohne Rangliste. Du teilst die Spieler in zwei Teams ein.</p>
              <div className="lk-reihe">
                <Link href={signedIn ? "/app/privatspiel/neu" : "/anmelden?next=/app/privatspiel/neu"} className="lk-btn lk-btn-leise lk-btn-klein">Privatspiel anlegen</Link>
              </div>
            </div>
          </>
        )}
        <div className="lk-karte space-y-3" data-testid="mode-tournament">
          <h3 className="lk-titel">{turnier.title}</h3>
          <p className="lk-text">{turnier.text}</p>
          <div className="lk-reihe">
            <Link href="/turniere" className="lk-btn lk-btn-leise lk-btn-klein">{turnier.view}</Link>
            <Link href={signedIn ? "/app/turniere/neu" : "/anmelden?next=/app/turniere/neu"} className="lk-btn lk-btn-leise lk-btn-klein">{turnier.host}</Link>
          </div>
        </div>
      </div>
    </section>
  );
}
