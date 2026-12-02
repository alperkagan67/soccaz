"use client";

import "../../assistent-look.css";
import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { IconHaken, IconPfeilRechts, Punkte } from "../../assistent-look";

type Props = { klasse: string; id: string; name: string; teams: number; stadt: string; zeit: string; kosten: string; privat: boolean; link: string | null; kontoSatz?: string };

/** Abschlussseite im Look der Musterseite: das Turnier steht, Einladungslink zum Kopieren und Teilen, weiter zur Turnierseite. */
export function TurnierFertig({ klasse, id, name, teams, stadt, zeit, kosten, privat, link, kontoSatz }: Props) {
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
    ["Sichtbarkeit", privat ? "Privat, nur über den Einladungslink" : "Öffentlich in der Turnierliste"],
  ];
  return (
    <section ref={abschnitt} className={`assistent-look ak-fertig ${klasse}`} data-fokus-layout data-testid="turnier-angelegt" aria-labelledby="fertig-titel">
      <div className="ak-kopf">
        <div className="ak-spalte">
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
      <div className="ak-spalte ak-buehne">
        <p className="ak-fertig-ueber" role="status">
          <span className="ak-fertig-haken">
            <IconHaken />
          </span>
          Turnier angelegt
        </p>
        <h1 id="fertig-titel" ref={titel} tabIndex={-1} className="ak-titel">
          {name}
        </h1>
        <div className="ak-spielerkarte" data-testid="fertig-zusammenfassung">
          <div className="ak-spielerkarte-kopf">
            <span className="ak-spielerkarte-zahl">{teams}</span>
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
        {link && (
          <section className="ak-fertig-karte ak-spielerkarte" aria-labelledby="fertig-link-titel" data-testid="tournament-link">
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
        <Link href={`/turniere/${id}`} className="ak-btn ak-btn-haupt" data-testid="fertig-zum-turnier">
          Zum Turnier
          <IconPfeilRechts />
        </Link>
      </div>
    </section>
  );
}
