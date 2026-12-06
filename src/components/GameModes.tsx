import Link from "next/link";
import type { Translator } from "@/lib/i18n";
import { EINSTIEG_ALT, type SucheEinstieg } from "@/lib/suche-einstieg";

/** Die drei Spielarten, klar getrennt: Teamspiel, Privatspiel, Turnier. aus = Zahlungen AUS (keine Zahlungsaussage). nurTurnier (Startseite, TURNIER_ONLY): nur die Turnier-Karte, Texte aus i18n (t). */
export function GameModes({ signedIn, aus, quiet = false, nurTurnier = false, t, einstieg = EINSTIEG_ALT }: { signedIn: boolean; aus: boolean; quiet?: boolean; nurTurnier?: boolean; t?: Translator; einstieg?: SucheEinstieg }) {
  const card = "card flex flex-col gap-2";
  // !py-2: .btn hat keinen senkrechten Innenabstand; bricht ein Label in der schmalen Spalte (z. B. „Offene Spiele ansehen“ bei 1280 px) in zwei Zeilen, saß der Text sonst bei 3,5 px am Rand (Impeccable-Lauf M3, cramped-padding)
  const main = quiet ? "btn btn-ghost !py-2" : "btn btn-primary !py-2"; // quiet: auf Seiten mit eigener Hauptaktion (/app) kein weiterer oranger Knopf
  const turnier = nurTurnier && t
    ? { section: t("modes.turnier.heading"), heading: t("modes.turnier.heading"), title: t("modes.turnier.title"), text: t("modes.turnier.text"), view: t("modes.turnier.view"), host: t("modes.turnier.host") }
    : { section: "Spielarten", heading: "Was möchtest du spielen?", title: "Turnier", text: `Mehrere Teams, K.-o.-System${aus ? "" : ", Eintritt pro Spieler"}. Turniere sind privat und laufen über einen Einladungslink des Veranstalters.`, view: "Turniere ansehen", host: "Turnier veranstalten" };
  return (
    <section className="space-y-3" aria-label={turnier.section} data-testid="game-modes">
      <h2 className="text-lg font-semibold">{turnier.heading}</h2>
      <div className={nurTurnier ? "grid gap-3" : "grid gap-3 sm:grid-cols-3"}>
        {!nurTurnier && (
          <>
        <div className={card} data-testid="mode-team">
          <h3 className="font-bold">Teamspiel</h3>
          <p className="flex-1 text-sm text-muted">Dein Team gegen ein anderes Team. Der Captain öffnet eine Lobby, die für alle sichtbar ist, ein anderes Team tritt an.</p>
          <Link href={einstieg.href} className={main}>{einstieg.label}</Link>
          <Link href="/suche" className="btn btn-ghost !py-2">Offene Spiele ansehen</Link>
        </div>
        <div className={card} data-testid="mode-private">
          <h3 className="font-bold">Privatspiel</h3>
          <p className="flex-1 text-sm text-muted">Für deine Freundesgruppe: nicht öffentlich, nur per Einladungslink, ohne Rangliste. Dein Team spielt gegen ein anderes Team, die Spieler tragen sich in der Lobby ein.</p>
          <Link href={signedIn ? "/app/privatspiel/neu" : "/anmelden?next=/app/privatspiel/neu"} className={main}>Privatspiel anlegen</Link>
        </div>
          </>
        )}
        <div className={card} data-testid="mode-tournament">
          <h3 className="font-bold">{turnier.title}</h3>
          <p className="flex-1 text-sm text-muted">{turnier.text}</p>
          <Link href="/turniere" className={main}>{turnier.view}</Link>
          <Link href={signedIn ? "/app/turniere/neu" : "/anmelden?next=/app/turniere/neu"} className="btn btn-ghost !py-2">{turnier.host}</Link>
        </div>
      </div>
    </section>
  );
}
