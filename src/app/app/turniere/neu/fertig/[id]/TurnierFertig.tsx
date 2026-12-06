"use client";

import "../../assistent-look.css";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import Image from "next/image";
import Link from "next/link";
import { IconHaken, IconPfeilRechts, Punkte } from "../../assistent-look";

type Props = { klasse: string; id: string; name: string; teams: number; stadt: string; zeit: string; kosten: string; anmeldeschluss: string | null; privat: boolean; link: string | null; kontoSatz?: string };

const Pokal = () => (
  <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden focusable={false}>
    <path d="M14 6h20v12a10 10 0 0 1-20 0V6Z" />
    <path d="M14 10H7v3a7 7 0 0 0 7 7M34 10h7v3a7 7 0 0 1-7 7" />
    <path d="M24 28v8M16 42h16M19 36h10v6H19z" />
  </svg>
);

// Konfetti: nur Anordnung, kein Inhalt; läuft einmal und nur ohne reduzierte Bewegung (das CSS lässt sonst alles unsichtbar)
const KONFETTI = Array.from({ length: 18 }, (_, i) => ({ x: `${4 + ((i * 53) % 92)}%`, v: `${(i * 97) % 600}ms`, dx: `${((i % 5) - 2) * 36}px`, c: ["#ff6a1f", "#ffc4a0", "#4ade80", "#eef4f0"][i % 4] }));

/** Abschlussseite im Look der Musterseite: das Turnier steht (Feier-Moment), Einladungslink zum Kopieren und Teilen, weiter zur Turnierseite. */
export function TurnierFertig({ klasse, id, name, teams, stadt, zeit, kosten, anmeldeschluss, privat, link, kontoSatz }: Props) {
  const [kopiert, setKopiert] = useState(false);
  const abschnitt = useRef<HTMLElement>(null);
  const titel = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const a = abschnitt.current;
    a?.removeAttribute("data-fokus-ende");
    document.body.setAttribute("data-fokus-layout", "");
    titel.current?.focus();
    return () => {
      a?.setAttribute("data-fokus-ende", "");
      document.body.removeAttribute("data-fokus-layout");
    };
  }, []);
  async function kopiere() {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setKopiert(true);
      setTimeout(() => setKopiert(false), 2000);
    } catch {
      /* der Link ist markierbar */
    }
  }
  const zeilen: [string, string][] = [
    ["Stadt", stadt],
    ["Zeit", zeit],
    ["Kosten", kosten],
    ...(anmeldeschluss ? ([["Anmeldeschluss", anmeldeschluss]] as [string, string][]) : []),
    ["Sichtbarkeit", privat ? "Privat, nur über den Einladungslink" : "Öffentlich in der Turnierliste"],
  ];
  return (
    <section ref={abschnitt} className={`assistent-look ak-fertig ${klasse}`} data-fokus-layout data-testid="turnier-angelegt" aria-labelledby="fertig-titel">
      <div className="ak-konfetti" aria-hidden>
        {KONFETTI.map((k, i) => (
          <span key={i} style={{ "--x": k.x, "--v": k.v, "--dx": k.dx, "--c": k.c } as CSSProperties} />
        ))}
      </div>
      <div className="ak-kopf">
        <div className="ak-spalte ak-weit">
          <div className="ak-kopfzeile">
            <span className="ak-markenzeile">
              <Image src="/brand/socca-logo.jpeg" alt="Socaz" width={80} height={80} className="ak-logo" priority />
              <span className="ak-marke" aria-hidden>
                SOCAZ
              </span>
            </span>
          </div>
        </div>
      </div>
      <div className="ak-spalte ak-weit ak-buehne ak-fertig-raster">
        <div className="ak-f-kopf">
          <span className="ak-siegel" aria-hidden>
            <Pokal />
          </span>
          <p className="ak-fertig-ueber" role="status">
            <span className="ak-fertig-haken">
              <IconHaken />
            </span>
            Turnier angelegt
          </p>
          <h1 id="fertig-titel" ref={titel} tabIndex={-1} className="ak-titel">
            {name}
          </h1>
        </div>
        <div className="ak-f-karte">
          <div className="ak-sammelkarte" data-testid="fertig-zusammenfassung">
            <span className="ak-sammel-geist" aria-hidden>
              {teams}
            </span>
            <div className="ak-spielerkarte-kopf">
              <span className="ak-sammel-zahl">{teams}</span>
              <span className="ak-spielerkarte-wort">Teams</span>
              <Punkte n={teams} />
            </div>
            <ul className="ak-zeilen" aria-label="Dein Turnier">
              {zeilen.map(([label, wert]) => (
                <li key={label} className="ak-zeile">
                  <p className="m-0">
                    <span className="ak-zeile-label">{label}</span>
                    <span className="ak-zeile-wert">{wert}</span>
                  </p>
                </li>
              ))}
            </ul>
          </div>
        </div>
        {link && (
          <section className="ak-f-link ak-fertig-karte ak-spielerkarte" aria-labelledby="fertig-link-titel" data-testid="tournament-link">
            <h2 id="fertig-link-titel" className="ak-fertig-titel">
              Lade die Teams ein
            </h2>
            <input readOnly value={link} className="ak-fertig-link" aria-label="Einladungslink zum Turnier" onFocus={(e) => e.currentTarget.select()} />
            <div className="ak-fertig-reihe">
              <button type="button" onClick={kopiere} className="ak-btn ak-btn-leise">
                {kopiert ? "Kopiert" : "Link kopieren"}
              </button>
              <a href={`https://wa.me/?text=${encodeURIComponent(`${kontoSatz ? `${kontoSatz} ` : ""}Turnier ${name} auf Socaz: ${link}`)}`} target="_blank" rel="noopener noreferrer" className="ak-btn ak-btn-haupt">
                WhatsApp
              </a>
            </div>
            <p className="ak-fertig-klein">Nur wer diesen Link hat, findet das private Turnier. Jedes Team schickt einen Captain, die Mitspieler kommen über die Einladung ihres Teams.</p>
          </section>
        )}
        <div className="ak-f-aktion">
          <Link href={`/turniere/${id}`} className="ak-btn ak-btn-haupt" data-testid="fertig-zum-turnier">
            Zum Turnier
            <IconPfeilRechts />
          </Link>
        </div>
      </div>
    </section>
  );
}
