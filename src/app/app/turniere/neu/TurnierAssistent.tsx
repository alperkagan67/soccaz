"use client";

// „Turnier anlegen“ als Assistent (docs/design/richtung-entwurf.md): Teams, Stadt, Halle mit Preisen, Zeit, Prüfen. Jede Antwort grenzt die nächste ein.
// Look: Flutlicht-Abend (assistent-look.css, docs/design/musterseite-look.md): Auswahl als große Karten, Eingaben als Kacheln, Zähler statt Zahlenfeldern.
// Nur Oberfläche und Texte: Rechnen und Prüfen in src/lib/turnier-assistent.ts, Anlegen in src/server/turnier-assistent-actions.ts (der Browser schickt nie einen Preis).
import "./assistent-look.css";
import { useMemo, useState, type ReactNode } from "react";
import { anzeige } from "./anzeige-font";
import { Assistent, type AssistentSchritt, type SchrittProps } from "@/components/ui/Assistent";
import { ANMELDESCHLUSS_VORLAUF_TAGE, anmeldeschlussVorschlag } from "@/lib/anmeldeschluss";
import { formatEuro } from "@/lib/money";
import { formatDateTime, parseBerlinLocal } from "@/lib/time";
import { planFits } from "@/lib/tournament";
import {
  anmeldeschluss,
  beginn,
  dauerText,
  EIGENE_HALLE,
  eigeneHalleOhneKosten,
  HALLENZEIT_MAX,
  HALLENZEIT_MIN,
  HALLENZEIT_SCHRITT,
  hallenKostenCents,
  hallenzeit,
  nichtVorMin,
  planDauer,
  pruefeAbschluss,
  pruefeHalle,
  pruefeTeams,
  pruefeZeit,
  TEAMS_WAHL,
  type Ausgeblendet,
  type HalleKarte,
} from "@/lib/turnier-assistent";
import { GAP_MAX_MINUTEN, GAP_MIN_MINUTEN, GAP_STANDARD_MINUTEN, tieBreakHinweis } from "@/lib/turnier-grenzen";
import { CITIES } from "@/lib/validation";
import { ZP } from "@/lib/zahlungspflicht-texte";
import { turnierAusAssistentAction } from "@/server/turnier-assistent-actions";
import { AufWunsch, DatumZaehler, Fehlerzeile, datumLang, FeldSymbol, Hinweis, IconInfo, Karten, Kachel, Pillen, Punkte, Schalter, Tage, tageAb, UhrZaehler, Zaehler } from "./assistent-look";


export type TurnierAssistentProps = {
  min: string;
  defaultCity: string | null;
  hallen: HalleKarte[];
  /** Nur für Plattform-Admins gefüllt: Partnerhallen, die nicht angeboten werden, mit Grund. */
  ausgeblendet: Ausgeblendet[];
  /** Zahlungen AUS: jedes Turnier ist kostenlos. */
  free: boolean;
  kartenzahlung: boolean;
  standardCents: number | null;
};

const SCHNELLE_UHRZEITEN = ["10:00", "12:00", "14:00", "16:00", "18:00"];
const SPIELZEIT_MIN = 5;
const SPIELZEIT_MAX = 90;
const SPIELZEIT_SCHRITT = 5;

const gewaehlt = (p: SchrittProps, hallen: HalleKarte[]) => hallen.find((h) => h.id === p.werte.venueId);

/** Was die Halle für die gewählte Hallenzeit kostet, als Satz. Derselbe Rechenweg wie am Server, hier nur Anzeige. */
function kostenSatz(p: SchrittProps, a: TurnierAssistentProps): string {
  if (a.free) return "Kostenlos.";
  const minuten = hallenzeit(p.werte);
  const halle = gewaehlt(p, a.hallen);
  if (halle) return `Hallenkosten: ${formatEuro(hallenKostenCents(halle.price60Cents, minuten))} (${formatEuro(halle.price60Cents)} je 60 Minuten mal ${dauerText(minuten)}).`;
  if (eigeneHalleOhneKosten(a.kartenzahlung, a.standardCents)) return "Ohne Hallenkosten: Mit eigener Halle wird nichts über die App eingezogen.";
  return `Hallenkosten: ${formatEuro(hallenKostenCents(a.standardCents!, minuten))} (Standardpreis ${formatEuro(a.standardCents!)} je 60 Minuten mal ${dauerText(minuten)}).`;
}

function TeamsSchritt({ p }: { p: SchrittProps }) {
  return (
    <>
      <Karten
        name="maxTeams"
        legend="Anzahl Teams"
        wert={p.werte.maxTeams}
        onWaehle={(w) => p.setze("maxTeams", w)}
        raster="ak-raster-teams"
        kartenKlasse="ak-teamkarte"
        fehler={p.fehler.maxTeams}
        optionen={TEAMS_WAHL.map((n) => ({
          value: String(n),
          testId: `teams-${n}`,
          children: (
            <>
              <span className="ak-ecke" aria-hidden />
              <span className="ak-geist" aria-hidden>
                {n}
              </span>
              <span className="ak-zahl">{n}</span>
              <span className="ak-zahl-wort">Teams</span>
              <span className="ak-zahl-info">{n - 1} Spiele</span>
              <Punkte n={n} />
            </>
          ),
        }))}
      />
      {Object.keys(pruefeTeams(p.werte)).length === 0 && (
        <Hinweis data-testid="plan-hinweis" role="status">
          {Number(p.werte.maxTeams) - 1} Spiele um den Turniersieg, der Spielplan dauert höchstens {planDauer(p.werte)} Minuten (zwei Plätze). Spielzeit und Puffer stellst du am Ende ein.
        </Hinweis>
      )}
    </>
  );
}

function StadtSchritt({ p, a }: { p: SchrittProps; a: TurnierAssistentProps }) {
  return (
    <Karten
      name="city"
      legend="Stadt"
      wert={p.werte.city}
      onWaehle={(stadt) => {
        const bisher = a.hallen.find((h) => h.id === p.werte.venueId);
        p.setze("city", stadt);
        // eine frühere Hallenwahl, die nicht zur neuen Stadt passt, wird verworfen und das wird gesagt
        if (bisher && bisher.city !== stadt) {
          p.setze("venueId", "");
          p.setze("verworfen", bisher.name);
        }
      }}
      raster="ak-raster-staedte"
      kartenKlasse="ak-stadtkarte"
      fehler={p.fehler.city}
      optionen={CITIES.map((c) => ({
        value: c,
        children: (
          <>
            <span className="ak-initial" aria-hidden>
              {c.startsWith("Andere") ? "+" : c[0]}
            </span>
            <span>{c}</span>
          </>
        ),
      }))}
    />
  );
}

function HallenSchritt({ p, a }: { p: SchrittProps; a: TurnierAssistentProps }) {
  const stadt = p.werte.city;
  const hallen = a.hallen.filter((h) => h.city === stadt);
  const versteckt = a.ausgeblendet.filter((h) => h.city === stadt);
  return (
    <>
      {p.werte.verworfen && (
        <Hinweis art="warn" role="status" data-testid="halle-verworfen">
          Deine Wahl „{p.werte.verworfen}“ liegt nicht in {stadt} und wurde entfernt.
        </Hinweis>
      )}
      {!a.free && hallen.length > 0 && (
        <Hinweis data-testid="halle-nicht-kostenlos">
          Mit einer Halle aus der Liste ist das Turnier nicht kostenlos: Es gilt ihr Preis. Die Hallenkosten teilen sich alle Spieler; den Betrag siehst du im nächsten Schritt und in der Zusammenfassung.
        </Hinweis>
      )}
      {hallen.length === 0 && (
        <Hinweis data-testid="keine-halle">In {stadt} gibt es noch keine Halle, die du hier wählen kannst. Wähle eine andere Stadt oder nimm deine eigene Halle.</Hinweis>
      )}
      <Karten
        name="venueId"
        legend={`Halle in ${stadt}`}
        wert={p.werte.venueId}
        onWaehle={(w) => {
          p.setze("venueId", w);
          p.setze("verworfen", "");
        }}
        raster="ak-raster-liste"
        kartenKlasse="ak-hallenkarte"
        fehler={p.fehler.venueId}
        optionen={[
          ...hallen.map((h) => ({
            value: h.id,
            testId: "halle-option",
            children: (
              <>
              <FeldSymbol />
              <span className="min-w-0">
                <span className="ak-hallenname">{h.name}</span>
                {h.address && <span className="ak-hallenadresse">{h.address}</span>}
                <span className="ak-chips">
                  {!a.free && <span className="ak-chip">{`60 Min. ${formatEuro(h.price60Cents)}`}</span>}
                  {!a.free && h.price90Cents !== null && <span className="ak-chip">{`90 Min. ${formatEuro(h.price90Cents)}`}</span>}
                  <span className="ak-chip">{h.courts} Plätze</span>
                </span>
              </span>
              </>
            ),
          })),
          {
            value: EIGENE_HALLE,
            testId: "halle-eigen",
            className: "ak-karte-gestrichelt",
            children: (
              <span className="min-w-0">
                <span className="ak-hallenname">Meine Halle ist nicht dabei</span>
                {!a.free && (
                  <span className="ak-hallenadresse">
                    {eigeneHalleOhneKosten(a.kartenzahlung, a.standardCents)
                      ? "Dann ist nur ein Turnier ohne Hallenkosten möglich: Soll die Halle über die App bezahlt werden, wähle eine Halle aus der Liste."
                      : `Dann gilt der Standardpreis von ${formatEuro(a.standardCents!)} je 60 Minuten.`}
                  </span>
                )}
              </span>
            ),
          },
        ]}
      />
      {p.werte.venueId === EIGENE_HALLE && (
        <Kachel name="venueText" label="Name und Adresse deiner Halle" required error={p.fehler.venueText}>
          <input maxLength={120} {...p.feld("venueText")} />
        </Kachel>
      )}
      {versteckt.length > 0 && (
        <details className="ak-hinweis ak-hinweis-leise block" data-testid="hallen-ausgeblendet">
          <summary className="ak-admin-kopf">
            <IconInfo />
            <span>Nur für Admins: {versteckt.length} {versteckt.length === 1 ? "Halle" : "Hallen"} ausgeblendet</span>
          </summary>
          <ul className="m-0 list-none space-y-1 p-0 pb-1">
            {versteckt.map((h) => (
              <li key={`${h.name}-${h.grund}`}>
                {h.name}: {h.grund}
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

function ZeitSchritt({ p, a }: { p: SchrittProps; a: TurnierAssistentProps }) {
  const plan = planDauer(p.werte);
  const minuten = hallenzeit(p.werte);
  const { overMinutes } = planFits({ totalMinutes: plan }, minuten);
  const tageKarten = tageAb(a.min.slice(0, 10));
  return (
    <>
      <div className="space-y-3">
        <Zaehler
          name="dauer"
          label="Wie lange braucht ihr die Halle?"
          wert={minuten}
          min={HALLENZEIT_MIN}
          max={HALLENZEIT_MAX}
          schritt={HALLENZEIT_SCHRITT}
          onAendere={(n) => p.setze("dauer", String(n))}
          anzeige={dauerText(minuten)}
          fehler={p.fehler.dauer}
          testId="hallenzeit"
        />
        <p className="ak-hilfe" data-testid="kosten-hinweis">
          Der Spielplan dauert höchstens {plan} Minuten (Standard: {Number(p.werte.matchMinutes) || 15} Min. pro Spiel, {Number(p.werte.gapMinutes) || 0} Min. Puffer; am Ende änderbar). {kostenSatz(p, a)}
        </p>
      </div>
      {overMinutes > 0 && (
        <Hinweis art="warn" role="status" data-testid="dauer-warnung">
          Der Spielplan ist {overMinutes} Minuten länger als diese Hallenzeit: mehr Hallenzeit wählen oder in der Zusammenfassung die Spielzeit oder den Puffer verkleinern.
        </Hinweis>
      )}
      <div className="space-y-3">
        <Tage ab={a.min.slice(0, 10)} wert={p.werte.datum} onWaehle={(tag) => p.setze("datum", tag)} />
        <AufWunsch offen={Boolean(p.fehler.datum) || (Boolean(p.werte.datum) && !tageKarten.includes(p.werte.datum))} knopf="Anderes Datum wählen">
          <div className="space-y-3">
            <DatumZaehler name="datum" label="Anderer Tag" wert={p.werte.datum} ab={a.min.slice(0, 10)} onAendere={(tag) => p.setze("datum", tag)} fehler={p.fehler.datum} testId="datum-zaehler" />
            <AufWunsch offen={false} knopf="Datum direkt eingeben">
              <Kachel name="datum" label="Tag" hint={p.werte.datum ? datumLang(p.werte.datum) : undefined}>
                <input type="date" min={a.min.slice(0, 10)} {...p.feld("datum")} />
              </Kachel>
            </AufWunsch>
          </div>
        </AufWunsch>
        <Pillen name="uhrzeit-schnell" legend="Beliebte Startzeiten" wert={p.werte.uhrzeit} optionen={SCHNELLE_UHRZEITEN} onWaehle={(w) => p.setze("uhrzeit", w)} />
        <AufWunsch offen={Boolean(p.fehler.uhrzeit) || (Boolean(p.werte.uhrzeit) && !SCHNELLE_UHRZEITEN.includes(p.werte.uhrzeit))} knopf="Andere Startzeit wählen">
          <div className="space-y-3">
            <UhrZaehler name="uhrzeit" label="Startzeit" wert={p.werte.uhrzeit} onAendere={(uhr) => p.setze("uhrzeit", uhr)} fehler={p.fehler.uhrzeit} testId="uhr-zaehler" />
            <AufWunsch offen={false} knopf="Startzeit direkt eingeben">
              <Kachel name="uhrzeit" label="Startzeit">
                <input type="time" step={900} {...p.feld("uhrzeit")} />
              </Kachel>
            </AufWunsch>
          </div>
        </AufWunsch>
      </div>
      <Hinweis art="leise" data-testid="zeit-zwischenstand">
        Hinweis: Öffnungszeiten, Sperrzeiten und bestehende Buchungen der Halle werden hier noch nicht berücksichtigt, und die Halle ist damit nicht gebucht. Bitte kläre die Zeit mit der Halle, bevor du das Turnier anlegst.
      </Hinweis>
    </>
  );
}

function Zeile({ label, wert, aendern, schluessel, p, onAendere }: { label: string; wert: string; aendern?: string; schluessel: string; p: SchrittProps; onAendere?: () => void }) {
  return (
    <li className="ak-zeile" data-testid={`summary-${schluessel}`}>
      <p className="m-0 min-w-0">
        <span className="ak-zeile-label">{label}</span>
        <span className="ak-zeile-wert">{wert}</span>
      </p>
      <button type="button" className="ak-btn ak-btn-leise ak-btn-klein shrink-0" aria-label={`${label} ändern`} onClick={onAendere ?? (() => aendern && p.geheZu?.(aendern))}>
        Ändern
      </button>
    </li>
  );
}

function PruefenSchritt({ p, a }: { p: SchrittProps; a: TurnierAssistentProps }) {
  const w = p.werte;
  const [bearbeiteSpiel, setBearbeiteSpiel] = useState(false);
  const halle = gewaehlt(p, a.hallen);
  const start = parseBerlinLocal(beginn(w));
  const vorschlag = anmeldeschlussVorschlag(beginn(w), a.min);
  const spiel = Number(w.matchMinutes) || 15;
  const puffer = Number(w.gapMinutes) || 0;
  const { overMinutes } = planFits({ totalMinutes: planDauer(w) }, hallenzeit(w));
  return (
    <>
      <div className="ak-spielerkarte" data-testid="turnier-zusammenfassung">
        <div className="ak-spielerkarte-kopf">
          <span className="ak-spielerkarte-zahl">{w.maxTeams}</span>
          <span className="ak-spielerkarte-wort">Teams im K.-⁠o.-⁠System</span>
        </div>
        <ul aria-label="Deine Angaben" className="ak-zeilen">
          <Zeile p={p} schluessel="teams" aendern="teams" label="Teams" wert={`${w.maxTeams} Teams`} />
          <Zeile p={p} schluessel="spiel" label="Spielzeit und Puffer" wert={`${spiel} Min. pro Spiel, ${puffer} Min. Puffer`} onAendere={() => setBearbeiteSpiel((x) => !x)} />
          {bearbeiteSpiel && (
            <li className="ak-bearbeiten" data-testid="spiel-bearbeiten">
              <Zaehler name="matchMinutes" label="Spielzeit pro Spiel" wert={spiel} min={SPIELZEIT_MIN} max={SPIELZEIT_MAX} schritt={SPIELZEIT_SCHRITT} onAendere={(n) => p.setze("matchMinutes", String(n))} anzeige={`${spiel} Min.`} fehler={p.fehler.matchMinutes} />
              <Zaehler name="gapMinutes" label="Puffer zwischen den Spielen" wert={puffer} min={GAP_MIN_MINUTEN} max={GAP_MAX_MINUTEN} schritt={1} onAendere={(n) => p.setze("gapMinutes", String(n))} anzeige={`${puffer} Min.`} fehler={p.fehler.gapMinutes} />
              <p className="ak-hilfe">{tieBreakHinweis(puffer)}</p>
              <p className="ak-hilfe" data-testid="plan-hinweis-pruefen">
                Der Spielplan dauert höchstens {planDauer(w)} Minuten.
              </p>
            </li>
          )}
          <Zeile p={p} schluessel="stadt" aendern="wo" label="Stadt" wert={w.city} />
          <Zeile p={p} schluessel="halle" aendern="halle" label="Halle" wert={halle ? halle.name : w.venueText || "—"} />
          <Zeile p={p} schluessel="zeit" aendern="zeit" label="Zeit" wert={start ? `${formatDateTime(start)} Uhr, ${dauerText(hallenzeit(w))}` : "—"} />
          <li className="ak-zeile" data-testid="summary-kosten">
            <p className="m-0 min-w-0">
              <span className="ak-zeile-label">Kosten</span>
              <span className="ak-zeile-wert">{kostenSatz(p, a)}</span>
            </p>
          </li>
        </ul>
      </div>
      {overMinutes > 0 && (
        <Hinweis art="warn" role="status" data-testid="dauer-warnung-pruefen">
          Der Spielplan ist {overMinutes} Minuten länger als die gewählte Hallenzeit.
        </Hinweis>
      )}
      <p className="ak-hilfe m-0">{a.free ? ZP.tournamentFreeNote : ZP.hintOrganizer}</p>
      <Kachel name="name" label="Name des Turniers" required error={p.fehler.name}>
        <input maxLength={80} placeholder="z. B. Hallencup" {...p.feld("name")} />
      </Kachel>
      <AnmeldeSchluss p={p} a={a} vorschlag={Boolean(vorschlag)} />
      <Schalter titel="Öffentlich in der Turnierliste zeigen" text="Standard ist privat: Das Turnier ist nur über den Einladungslink erreichbar." an={w.public === "on"} onAendere={(an) => p.setze("public", an ? "on" : "")} testId="public-schalter" />
    </>
  );
}

/** Kurzfassung der Kosten für die Turnierkarte. */
function kostenKurz(p: SchrittProps, a: TurnierAssistentProps): string | null {
  if (a.free) return "Kostenlos";
  const halle = gewaehlt(p, a.hallen);
  const minuten = hallenzeit(p.werte);
  if (halle) return `${formatEuro(hallenKostenCents(halle.price60Cents, minuten))} Hallenkosten`;
  if (p.werte.venueId === EIGENE_HALLE) return eigeneHalleOhneKosten(a.kartenzahlung, a.standardCents) ? "Ohne Hallenkosten" : `${formatEuro(hallenKostenCents(a.standardCents!, minuten))} Hallenkosten`;
  return null;
}

/** Das gewählte Datum ausgeschrieben („Samstag, 12.12.2026“): das native Feld zeigt je nach Browser Monat oder Tag zuerst. */
function AnmeldeSchluss({ p, a, vorschlag }: { p: SchrittProps; a: TurnierAssistentProps; vorschlag: boolean }) {
  const [offen, setOffen] = useState(false);
  const wert = anmeldeschluss(p.werte, a.min);
  const [tag, uhr] = wert.split("T");
  const fehler = p.fehler.registrationDeadline;
  const zeigen = offen || Boolean(fehler);
  // nie vor „jetzt“ (a.min = nächste Viertelstunde): wer „+“ drückt, bekommt keinen Zeitpunkt in der Vergangenheit; die Regeln (Zukunft, vor Beginn) prüft pruefeZeit unverändert
  const setzeTeil = (neuerTag: string, neueUhr: string) => {
    p.setze("registrationDeadline", nichtVorMin(`${neuerTag}T${neueUhr}`, a.min));
  };
  return (
    <div className="ak-feld" data-field="registrationDeadline" data-fehler={fehler ? "true" : undefined} tabIndex={fehler ? -1 : undefined} data-fehler-fokus={fehler ? "" : undefined}>
      <p className="ak-feld-label" style={{ marginBottom: "0.5rem" }}>
        <span>Anmeldeschluss</span>
        <span className="ak-feld-pflicht">Pflichtfeld</span>
      </p>
      <div className="ak-karte-ruhig">
        <p className="m-0 min-w-0" data-testid="anmeldeschluss-wert">
          <span className="ak-zeile-wert">{tag && uhr ? `${datumLang(tag)}, ${uhr} Uhr` : "Noch nicht gewählt"}</span>
        </p>
        <button type="button" className="ak-btn ak-btn-leise ak-btn-klein shrink-0" aria-expanded={zeigen} aria-label="Anmeldeschluss ändern" onClick={() => setOffen((x) => !x)}>
          Ändern
        </button>
      </div>
      <p className="ak-hilfe">
        Bis dahin können sich Teams anmelden. {vorschlag ? `Vorschlag: ${ANMELDESCHLUSS_VORLAUF_TAGE} Tage vor Beginn, änderbar.` : `Der Beginn ist zu nah für den Vorschlag von ${ANMELDESCHLUSS_VORLAUF_TAGE} Tagen davor: bitte Tag und Uhrzeit selbst wählen.`}
      </p>
      {fehler && (
        <Fehlerzeile id="field-registrationDeadline-error" name="registrationDeadline">
          {fehler}
        </Fehlerzeile>
      )}
      {zeigen && (
        <div className="space-y-3" data-testid="anmeldeschluss-bearbeiten">
          <DatumZaehler name="registrationDeadline" label="Anmeldeschluss: Tag" wert={tag ?? ""} ab={a.min.slice(0, 10)} onAendere={(t) => setzeTeil(t, uhr || "12:00")} />
          <UhrZaehler name="registrationDeadlineUhr" label="Anmeldeschluss: Uhrzeit" wert={uhr ?? ""} schritt={15} start="12:00" onAendere={(u) => setzeTeil(tag || a.min.slice(0, 10), u)} />
          <AufWunsch offen={false} knopf="Anmeldeschluss direkt eingeben">
            <Kachel name="registrationDeadlineNativ" label="Anmeldeschluss">
              <input type="datetime-local" step={900} min={a.min} value={wert} onChange={(e) => p.setze("registrationDeadline", e.target.value)} />
            </Kachel>
          </AufWunsch>
        </div>
      )}
    </div>
  );
}

/** Grobe Schätzung pro Spieler (4 bis 6 Spieler je Team); der Preis steht erst fest, wenn alle Kader voll sind. */
function proSpieler(p: SchrittProps, a: TurnierAssistentProps, teams: number): string | null {
  if (a.free) return "kostenlos";
  const halle = gewaehlt(p, a.hallen);
  const minuten = hallenzeit(p.werte);
  const cents = halle ? hallenKostenCents(halle.price60Cents, minuten) : p.werte.venueId === EIGENE_HALLE && !eigeneHalleOhneKosten(a.kartenzahlung, a.standardCents) && a.standardCents ? hallenKostenCents(a.standardCents, minuten) : p.werte.venueId === EIGENE_HALLE ? 0 : null;
  if (cents === null) return null;
  if (cents === 0) return "kostenlos";
  return `ca. ${formatEuro(Math.round(cents / (teams * 6)))} bis ${formatEuro(Math.round(cents / (teams * 4)))}`;
}

/** Turnierkarte rechts (ab 900 px): wächst mit den Antworten; Offenes steht gedämpft da. Nur Anzeige, für Screenreader ausgeblendet. */
function Seite({ p, a }: { p: SchrittProps; a: TurnierAssistentProps }) {
  const w = p.werte;
  const teams = Number(w.maxTeams) || 8;
  const halle = gewaehlt(p, a.hallen);
  const start = w.datum && w.uhrzeit ? parseBerlinLocal(beginn(w)) : null;
  const zeilen: [string, string | null][] = [
    ["Stadt", w.city || null],
    ["Halle", halle ? halle.name : w.venueId === EIGENE_HALLE ? w.venueText || "Eigene Halle" : null],
    ["Zeit", start ? `${formatDateTime(start)} Uhr, ${dauerText(hallenzeit(w))}` : null],
    ["Kosten", kostenKurz(p, a)],
    ["Spielplan", `${teams - 1} Spiele in ${Math.ceil(Math.log2(teams))} Runden`],
    ["Pro Spieler", proSpieler(p, a, teams)],
  ];
  const beantwortet = zeilen.slice(0, 4).filter(([, wert]) => wert).length;
  const offen = zeilen.slice(0, 4).find(([, wert]) => !wert);
  const naechstes = offen ? { Stadt: "Stadt wählen", Halle: "Halle wählen", Zeit: "Zeit festlegen", Kosten: "Kosten prüfen" }[offen[0]] : "Name vergeben und Turnier anlegen";
  return (
    <>
      <p className="ak-seitenkarte-titel">Dein Turnier</p>
      <div className="ak-seitenstand" aria-hidden>
        <span className="ak-seitenstand-bar" style={{ transform: `scaleX(${beantwortet / 4})` }} />
      </div>
      <div className="ak-spielerkarte ak-seitenkarte">
        <div className="ak-spielerkarte-kopf">
          <span className="ak-spielerkarte-zahl">{teams}</span>
          <span className="ak-spielerkarte-wort">Teams</span>
          <Punkte n={teams} />
        </div>
        <ul className="ak-zeilen">
          {zeilen.map(([label, wert]) => (
            <li key={label} className="ak-zeile">
              <p className="m-0">
                <span className="ak-zeile-label">{label}</span>
                <span className={wert ? "ak-zeile-wert" : "ak-zeile-wert ak-leer"}>{wert ?? "noch offen"}</span>
              </p>
            </li>
          ))}
        </ul>
      </div>
      <p className="ak-naechstes" data-testid="seite-naechstes">
        <span className="ak-naechstes-label">Als Nächstes</span>
        <span className="ak-naechstes-wert">{naechstes}</span>
      </p>
    </>
  );
}

/** Inhalt eines Schritts: die Bühne in Assistent.tsx trägt Abstand und Bewegung, hier nur die Reihenfolge der Blöcke. */
const Inhalt = ({ children }: { children: ReactNode }) => <div className="ak-stapel">{children}</div>;

function baueSchritte(a: TurnierAssistentProps): readonly AssistentSchritt[] {
  return [
    {
      id: "teams",
      kurz: "Teams",
      felder: ["maxTeams", "matchMinutes", "gapMinutes"],
      titel: "Wie viele Teams?",
      beschreibung: "Tippe eine Karte an. Gespielt wird im K.-⁠o.-⁠System.",
      pruefe: pruefeTeams,
      render: (p) => (
        <Inhalt>
          <TeamsSchritt p={p} />
        </Inhalt>
      ),
    },
    {
      id: "wo",
      kurz: "Stadt",
      felder: ["city"],
      titel: "In welcher Stadt?",
      beschreibung: "Danach zeigen wir dir die Hallen vor Ort.",
      pruefe: (w): Record<string, string> => (w.city ? {} : { city: "Bitte wähle eine Stadt." }),
      render: (p) => (
        <Inhalt>
          <StadtSchritt p={p} a={a} />
        </Inhalt>
      ),
    },
    {
      id: "halle",
      kurz: "Halle",
      felder: ["venueId", "venueText"],
      titel: "Welche Halle?",
      pruefe: (w) => pruefeHalle(w, a.hallen),
      render: (p) => (
        <Inhalt>
          <HallenSchritt p={p} a={a} />
        </Inhalt>
      ),
    },
    {
      id: "zeit",
      kurz: "Zeit",
      felder: ["dauer", "datum", "uhrzeit"],
      titel: "Wann soll es losgehen?",
      pruefe: (w) => pruefeZeit(w, a.min),
      render: (p) => (
        <Inhalt>
          <ZeitSchritt p={p} a={a} />
        </Inhalt>
      ),
    },
    {
      id: "pruefen",
      kurz: "Prüfen",
      felder: ["name", "registrationDeadline", "public"],
      titel: "Prüfen und anlegen",
      beschreibung: "Fast geschafft: Schau noch einmal drüber und gib deinem Turnier einen Namen.",
      pruefe: (w) => pruefeAbschluss(w, a.min),
      render: (p) => (
        <Inhalt>
          <PruefenSchritt p={p} a={a} />
        </Inhalt>
      ),
    },
  ];
}

export function TurnierAssistent(props: TurnierAssistentProps) {
  const schritte = useMemo(() => baueSchritte(props), [props]);
  const stadt = props.defaultCity && (CITIES as readonly string[]).includes(props.defaultCity) ? props.defaultCity : CITIES[0];
  return (
    <Assistent
      id="turnier-anlegen"
      titel="Turnier anlegen in fünf Schritten"
      schritte={schritte}
      anfangswerte={{ maxTeams: "8", matchMinutes: "15", gapMinutes: String(GAP_STANDARD_MINUTEN), city: stadt }}
      abschlussLabel="Turnier anlegen"
      abschlussAction={turnierAusAssistentAction}
      browserZurueck
      look
      abbrechenHref="/turniere"
      klasse={anzeige.variable}
      seite={(p) => <Seite p={p} a={props} />}
    />
  );
}
