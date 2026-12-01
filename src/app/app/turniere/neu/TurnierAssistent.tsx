"use client";

// „Turnier anlegen“ als Assistent (docs/design/richtung-entwurf.md): Teams, Stadt, Halle mit Preisen, Zeit, Prüfen. Höchstens drei Eingaben je Schritt, jede Antwort grenzt die nächste ein.
// Nur Oberfläche und Texte: Rechnen und Prüfen in src/lib/turnier-assistent.ts, Anlegen in src/server/turnier-assistent-actions.ts (der Browser schickt nie einen Preis).
import { useMemo, type ReactNode } from "react";
import { Assistent, type AssistentSchritt, type SchrittProps } from "@/components/ui/Assistent";
import { Button } from "@/components/ui/Button";
import { Field, FIELD_CONTROL } from "@/components/ui/Field";
import { anmeldeschlussVorschlag } from "@/lib/anmeldeschluss";
import { formatEuro } from "@/lib/money";
import { formatDateTime, parseBerlinLocal } from "@/lib/time";
import { planFits } from "@/lib/tournament";
import {
  anmeldeschluss,
  beginn,
  dauerText,
  EIGENE_HALLE,
  eigeneHalleOhneKosten,
  HALLENZEITEN,
  hallenKostenCents,
  hallenzeit,
  planDauer,
  pruefeAbschluss,
  pruefeHalle,
  pruefeTeams,
  pruefeZeit,
  TEAMS_MAX,
  TEAMS_MIN,
  type Ausgeblendet,
  type HalleKarte,
} from "@/lib/turnier-assistent";
import { GAP_MAX_MINUTEN, GAP_MIN_MINUTEN, GAP_STANDARD_MINUTEN, tieBreakHinweis } from "@/lib/turnier-grenzen";
import { CITIES } from "@/lib/validation";
import { ZP } from "@/lib/zahlungspflicht-texte";
import { turnierAusAssistentAction } from "@/server/turnier-assistent-actions";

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

const WARNUNG = "rounded-lg border-2 border-ink p-3 text-sm font-semibold";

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

function HallenSchritt({ p, a }: { p: SchrittProps; a: TurnierAssistentProps }) {
  const stadt = p.werte.city;
  const hallen = a.hallen.filter((h) => h.city === stadt);
  const versteckt = a.ausgeblendet.filter((h) => h.city === stadt);
  const fehler = p.fehler.venueId;
  const wahl = (wert: string) => ({
    type: "radio" as const,
    name: "venueId",
    value: wert,
    checked: p.werte.venueId === wert,
    onChange: () => {
      p.setze("venueId", wert);
      p.setze("verworfen", "");
    },
    "aria-invalid": fehler ? true : undefined,
    "aria-describedby": fehler ? "field-venueId-error" : undefined,
    className: "mt-1 size-5 shrink-0 accent-accent ui-focus",
  });
  return (
    <>
      {p.werte.verworfen && (
        <p className={WARNUNG} role="status" data-testid="halle-verworfen">
          Deine Wahl „{p.werte.verworfen}“ liegt nicht in {stadt} und wurde entfernt.
        </p>
      )}
      <fieldset className="m-0 space-y-2 border-0 p-0">
        <legend className="label">Halle in {stadt}</legend>
        {!a.free && hallen.length > 0 && (
          <p className="text-sm" data-testid="halle-nicht-kostenlos">
            Mit einer Halle aus der Liste ist das Turnier nicht kostenlos: Es gilt ihr Preis. Die Hallenkosten teilen sich alle Spieler; den Betrag siehst du im nächsten Schritt und in der Zusammenfassung.
          </p>
        )}
        {hallen.length === 0 && (
          <p className="text-sm" data-testid="keine-halle">
            In {stadt} gibt es noch keine Halle, die du hier wählen kannst. Wähle eine andere Stadt oder nimm deine eigene Halle.
          </p>
        )}
        {hallen.map((h) => (
          <label key={h.id} className="card flex min-h-11 items-start gap-3" data-testid="halle-option">
            <input {...wahl(h.id)} />
            <span className="min-w-0 break-words">
              <span className="block font-semibold">{h.name}</span>
              {h.address && <span className="block text-sm text-muted">{h.address}</span>}
              <span className="block text-sm">
                {a.free ? "" : `60 Min. ${formatEuro(h.price60Cents)}${h.price90Cents === null ? "" : ` · 90 Min. ${formatEuro(h.price90Cents)}`} · `}
                {h.courts} Plätze
              </span>
            </span>
          </label>
        ))}
        <label className="card flex min-h-11 items-start gap-3" data-testid="halle-eigen">
          <input {...wahl(EIGENE_HALLE)} />
          <span>
            <span className="block font-semibold">Meine Halle ist nicht dabei</span>
            {!a.free && (
              <span className="block text-sm text-muted">
                {eigeneHalleOhneKosten(a.kartenzahlung, a.standardCents)
                  ? "Dann ist nur ein Turnier ohne Hallenkosten möglich: Soll die Halle über die App bezahlt werden, wähle eine Halle aus der Liste."
                  : `Dann gilt der Standardpreis von ${formatEuro(a.standardCents!)} je 60 Minuten.`}
              </span>
            )}
          </span>
        </label>
        {fehler && (
          <p id="field-venueId-error" role="alert" className="error text-sm" data-testid="error-venueId">
            {fehler}
          </p>
        )}
      </fieldset>
      {p.werte.venueId === EIGENE_HALLE && (
        <Field name="venueText" label="Name und Adresse deiner Halle" required error={p.fehler.venueText}>
          <input className={FIELD_CONTROL} maxLength={120} {...p.feld("venueText")} />
        </Field>
      )}
      {versteckt.length > 0 && (
        <details className="text-sm text-muted" data-testid="hallen-ausgeblendet">
          <summary className="min-h-11 cursor-pointer ui-focus">Nur für Admins: {versteckt.length} Halle(n) ausgeblendet</summary>
          <ul className="space-y-1">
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
  return (
    <>
      <Field
        name="dauer"
        label="Wie lange braucht ihr die Halle?"
        required
        error={p.fehler.dauer}
        hint={<span data-testid="kosten-hinweis">Der Spielplan dauert höchstens {plan} Minuten. {kostenSatz(p, a)}</span>}
      >
        <select className={FIELD_CONTROL} value={String(minuten)} onChange={(e) => p.setze("dauer", e.target.value)}>
          {HALLENZEITEN.map((m) => (
            <option key={m} value={m}>
              {dauerText(m)}
            </option>
          ))}
        </select>
      </Field>
      {overMinutes > 0 && (
        <p className={WARNUNG} role="status" data-testid="dauer-warnung">
          Der Spielplan ist {overMinutes} Minuten länger als diese Hallenzeit: mehr Hallenzeit wählen oder im ersten Schritt Teams, Spielzeit oder Puffer verkleinern.
        </p>
      )}
      <Field name="datum" label="Tag" required error={p.fehler.datum}>
        <input type="date" className={FIELD_CONTROL} min={a.min.slice(0, 10)} {...p.feld("datum")} />
      </Field>
      <Field name="uhrzeit" label="Startzeit" required error={p.fehler.uhrzeit}>
        <input type="time" step={900} className={FIELD_CONTROL} {...p.feld("uhrzeit")} />
      </Field>
      <p className="text-sm text-muted" data-testid="zeit-zwischenstand">
        Zwischenstand: Öffnungszeiten, Sperrzeiten und bestehende Buchungen der Halle werden noch nicht berücksichtigt, und die Halle ist damit nicht gebucht. Bitte kläre die Zeit mit der Halle, bevor du das Turnier anlegst.
      </p>
    </>
  );
}

function Zeile({ label, wert, aendern, schluessel, p }: { label: string; wert: string; aendern: string; schluessel: string; p: SchrittProps }) {
  return (
    <li className="flex items-center justify-between gap-4 border-b border-line py-2" data-testid={`summary-${schluessel}`}>
      <p className="min-w-0">
        <span className="block text-muted">{label}</span>
        <span className="block break-words font-medium">{wert}</span>
      </p>
      <div className="shrink-0">
        <Button variant="secondary" aria-label={`${label} ändern`} onClick={() => p.geheZu?.(aendern)}>
          Ändern
        </Button>
      </div>
    </li>
  );
}

function PruefenSchritt({ p, a }: { p: SchrittProps; a: TurnierAssistentProps }) {
  const w = p.werte;
  const halle = gewaehlt(p, a.hallen);
  const start = parseBerlinLocal(beginn(w));
  const vorschlag = anmeldeschlussVorschlag(beginn(w), a.min);
  return (
    <>
      <ul aria-label="Deine Angaben" className="m-0 list-none p-0 text-sm" data-testid="turnier-zusammenfassung">
        <Zeile p={p} schluessel="teams" aendern="teams" label="Teams" wert={`${w.maxTeams} Teams, ${w.matchMinutes} Min. Spielzeit, ${w.gapMinutes} Min. Puffer`} />
        <Zeile p={p} schluessel="stadt" aendern="wo" label="Stadt" wert={w.city} />
        <Zeile p={p} schluessel="halle" aendern="halle" label="Halle" wert={halle ? halle.name : w.venueText || "—"} />
        <Zeile p={p} schluessel="zeit" aendern="zeit" label="Zeit" wert={start ? `${formatDateTime(start)} Uhr, ${dauerText(hallenzeit(w))}` : "—"} />
      </ul>
      <p className="text-sm font-semibold" data-testid="summary-kosten">
        {kostenSatz(p, a)}
      </p>
      <p className="text-sm text-muted">{a.free ? ZP.tournamentFreeNote : ZP.hintOrganizer}</p>
      <Field name="name" label="Name des Turniers" required error={p.fehler.name}>
        <input className={FIELD_CONTROL} maxLength={80} {...p.feld("name")} />
      </Field>
      <Field
        name="registrationDeadline"
        label="Anmeldeschluss"
        required
        error={p.fehler.registrationDeadline}
        hint={vorschlag ? "Vorschlag: 4 Tage vor Beginn, änderbar." : "Der Beginn ist zu nah für den Vorschlag von 4 Tagen davor: bitte selbst eintragen."}
      >
        <input type="datetime-local" step={900} min={a.min} className={FIELD_CONTROL} value={anmeldeschluss(w, a.min)} onChange={(e) => p.setze("registrationDeadline", e.target.value)} />
      </Field>
      <label className="flex min-h-11 items-start gap-3 text-sm">
        <input type="checkbox" className="mt-1 size-5 accent-accent ui-focus" checked={w.public === "on"} onChange={(e) => p.setze("public", e.target.checked ? "on" : "")} />
        <span>
          <span className="block font-semibold">Öffentlich in der Turnierliste zeigen</span>
          <span className="block text-muted">Standard ist privat: Das Turnier ist nur über den Einladungslink erreichbar.</span>
        </span>
      </label>
    </>
  );
}

/** Inhalt eines Schritts mit Abstand zu den Knöpfen darunter. */
const Inhalt = ({ children }: { children: ReactNode }) => <div className="space-y-4 pb-4">{children}</div>;

function baueSchritte(a: TurnierAssistentProps): readonly AssistentSchritt[] {
  return [
    {
      id: "teams",
      felder: ["maxTeams", "matchMinutes", "gapMinutes"],
      titel: "Wie viele Teams?",
      beschreibung: "Gespielt wird im K.-o.-System.",
      pruefe: pruefeTeams,
      render: (p) => (
        <Inhalt>
          <Field name="maxTeams" label={`Anzahl Teams (${TEAMS_MIN} bis ${TEAMS_MAX})`} required error={p.fehler.maxTeams}>
            <input type="number" inputMode="numeric" min={TEAMS_MIN} max={TEAMS_MAX} className={FIELD_CONTROL} {...p.feld("maxTeams")} />
          </Field>
          <Field name="matchMinutes" label="Spielzeit pro Spiel (Minuten)" required error={p.fehler.matchMinutes}>
            <input type="number" inputMode="numeric" min={5} max={90} className={FIELD_CONTROL} {...p.feld("matchMinutes")} />
          </Field>
          <Field name="gapMinutes" label="Puffer zwischen den Spielen (Minuten)" required error={p.fehler.gapMinutes} hint={tieBreakHinweis(Number(p.werte.gapMinutes) || 0)}>
            <input type="number" inputMode="numeric" min={GAP_MIN_MINUTEN} max={GAP_MAX_MINUTEN} className={FIELD_CONTROL} {...p.feld("gapMinutes")} />
          </Field>
          {Object.keys(pruefeTeams(p.werte)).length === 0 && (
            <p className="text-sm font-semibold" data-testid="plan-hinweis">
              {Number(p.werte.maxTeams) - 1} Spiele um den Turniersieg, der Spielplan dauert höchstens {planDauer(p.werte)} Minuten (zwei Plätze).
            </p>
          )}
        </Inhalt>
      ),
    },
    {
      id: "wo",
      felder: ["city"],
      titel: "Wo?",
      pruefe: (w): Record<string, string> => (w.city ? {} : { city: "Bitte wähle eine Stadt." }),
      render: (p) => (
        <Inhalt>
        <Field name="city" label="Stadt" required error={p.fehler.city}>
          <select
            className={FIELD_CONTROL}
            value={p.werte.city}
            onChange={(e) => {
              const stadt = e.target.value;
              const bisher = a.hallen.find((h) => h.id === p.werte.venueId);
              p.setze("city", stadt);
              // eine frühere Hallenwahl, die nicht zur neuen Stadt passt, wird verworfen und das wird gesagt
              if (bisher && bisher.city !== stadt) {
                p.setze("venueId", "");
                p.setze("verworfen", bisher.name);
              }
            }}
          >
            {CITIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </Field>
        </Inhalt>
      ),
    },
    {
      id: "halle",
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
      felder: ["dauer", "datum", "uhrzeit"],
      titel: "Wann?",
      pruefe: (w) => pruefeZeit(w, a.min),
      render: (p) => (
        <Inhalt>
          <ZeitSchritt p={p} a={a} />
        </Inhalt>
      ),
    },
    {
      id: "pruefen",
      felder: ["name", "registrationDeadline", "public"],
      titel: "Prüfen und anlegen",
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
      titel="In fünf Schritten"
      schritte={schritte}
      anfangswerte={{ maxTeams: "8", matchMinutes: "15", gapMinutes: String(GAP_STANDARD_MINUTEN), city: stadt }}
      abschlussLabel="Turnier anlegen"
      abschlussAction={turnierAusAssistentAction}
      browserZurueck
    />
  );
}
