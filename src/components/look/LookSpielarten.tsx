import Link from "next/link";
import type { ReactNode } from "react";
import type { Translator } from "@/lib/i18n";
import { EINSTIEG_ALT, type SucheEinstieg } from "@/lib/suche-einstieg";
import { ohneUmbruch } from "./text";

const svg = { viewBox: "0 0 48 48", fill: "none", stroke: "currentColor", strokeWidth: 2.6, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true, focusable: false } as const;
const IconTeam = () => (
  <svg {...svg}>
    <rect x="6" y="9" width="36" height="30" rx="4" />
    <path d="M24 9v30" />
    <circle cx="24" cy="24" r="6" />
  </svg>
);
const IconPrivat = () => (
  <svg {...svg}>
    <path d="M15 21v-5a9 9 0 0 1 18 0v5" />
    <rect x="10" y="21" width="28" height="19" rx="4" />
  </svg>
);
const IconPokal = () => (
  <svg {...svg}>
    <path d="M14 6h20v12a10 10 0 0 1-20 0V6Z" />
    <path d="M14 10H7v3a7 7 0 0 0 7 7M34 10h7v3a7 7 0 0 1-7 7" />
    <path d="M24 28v8M16 42h16" />
  </svg>
);

/** Spielart als Sammelkarte: Eselsohr, Symbol in Orange, orange Rand und Leuchten bei Hover und Fokus. */
function Spielart({ testId, bild, zeichen, marke, titel, text, children, klasse = "" }: { testId: string; bild: ReactNode; zeichen: string; marke: string; titel: string; text: string; children: ReactNode; klasse?: string }) {
  return (
    <div className={`lk-karte lk-spielart ${klasse}`} data-testid={testId}>
      <div className="lk-spielart-kopf">
        <span className="lk-spielart-bild" aria-hidden>{bild}</span>
        <span className="lk-spielart-zahl">
          <span className="lk-gross lk-anzeige" aria-hidden>{zeichen}</span>
          <span className="lk-marke">{marke}</span>
        </span>
      </div>
      <h3 className="lk-titel">{titel}</h3>
      <p className="lk-text">{ohneUmbruch(text)}</p>
      <div className="lk-reihe">{children}</div>
    </div>
  );
}

/** Die Spielarten im Look. Die Hauptaktion der Seite steht im Kopf; hier sind alle Wege ruhig. Wortlaut und Test-IDs wie in GameModes (der Weg zu den offenen Lobbys steht schon im Kopf und wird hier nicht wiederholt). */
export function LookSpielarten({ signedIn, aus, nurTurnier = false, t, einstieg = EINSTIEG_ALT }: { signedIn: boolean; aus: boolean; nurTurnier?: boolean; t?: Translator; einstieg?: SucheEinstieg }) {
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
            <Spielart testId="mode-team" bild={<IconTeam />} zeichen="2" marke="2 Teams" titel="Teamspiel" text="Dein Team gegen ein anderes Team. Der Captain öffnet eine Lobby, die für alle sichtbar ist, ein anderes Team tritt an.">
              <Link href={einstieg.href} className="lk-btn lk-btn-leise lk-btn-klein">{einstieg.label}</Link>
            </Spielart>
            <Spielart testId="mode-private" bild={<IconPrivat />} zeichen="VS" marke="Freunde" titel="Privatspiel" text="Für deine Freundesgruppe: nicht öffentlich, nur per Einladungslink, ohne Rangliste. Dein Team spielt gegen ein anderes Team, die Spieler tragen sich in der Lobby ein.">
              <Link href={signedIn ? "/app/privatspiel/neu" : "/anmelden?next=/app/privatspiel/neu"} className="lk-btn lk-btn-leise lk-btn-klein">Privatspiel anlegen</Link>
            </Spielart>
          </>
        )}
        <Spielart testId="mode-tournament" bild={<IconPokal />} zeichen="8" marke="4 bis 16 Teams" klasse="lk-spielart-breit" titel={turnier.title} text={turnier.text}>
          <Link href="/turniere" className="lk-btn lk-btn-leise lk-btn-klein">{turnier.view}</Link>
          <Link href={signedIn ? "/app/turniere/neu" : "/anmelden?next=/app/turniere/neu"} className="lk-btn lk-btn-leise lk-btn-klein">{turnier.host}</Link>
        </Spielart>
      </div>
    </section>
  );
}
