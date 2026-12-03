"use client";

// „Spiel suchen“ als Assistent (docs/ux/umbau-suche-assistent.md): eine Frage je Bildschirm, nur Mögliches, am Ende eine Zusammenfassung mit „Ändern“.
// Nutzt den Baustein `Assistent` unverändert. Entfallende Schritte (ein Captain-Team = kein Teamschritt) fehlen einfach in der Schrittliste.
// Rechnen und Prüfen: src/lib/suche-assistent.ts. Absenden: src/server/suche-assistent-actions.ts (leitet an die bestehenden Aktionen weiter, der Server prüft wie bisher).
import { useMemo, useState } from "react";
import { Assistent, type AssistentSchritt, type SchrittProps } from "@/components/ui/Assistent";
import { DateField } from "@/components/ui/DateField";
import { DateTimeField } from "@/components/ui/DateTimeField";
import { Field, FIELD_CONTROL } from "@/components/ui/Field";
import { TimeField } from "@/components/ui/TimeField";
import { STRENGTH_LABELS } from "@/lib/labels";
import { MAX_WINDOWS } from "@/lib/matchmaking";
import {
  ART_TEXT,
  pruefeArt,
  pruefeTeam,
  pruefeWann,
  pruefeWo,
  SCHRITT_FELDER,
  STAERKE_ERKLAERUNG,
  SUCHE_ASSISTENT_ID,
  zusammenfassung,
} from "@/lib/suche-assistent";
import { formatDateTime } from "@/lib/time";
import { CITIES } from "@/lib/validation";
import { sucheAssistentAction } from "@/server/suche-assistent-actions";

type TeamOption = { id: string; name: string; city: string; strength: number };

const staerkeText = (v: string) => (STRENGTH_LABELS[Number(v) as keyof typeof STRENGTH_LABELS] ? `${v} – ${STRENGTH_LABELS[Number(v) as keyof typeof STRENGTH_LABELS]}` : v);

function Auswahl({ p, name, optionen }: { p: SchrittProps; name: string; optionen: { wert: string; titel: string; text: string }[] }) {
  return (
    <fieldset className="space-y-2" data-testid={`auswahl-${name}`}>
      <legend className="sr-only">Auswahl</legend>
      {optionen.map((o) => (
        <label key={o.wert} className={`card block cursor-pointer space-y-1 ${p.werte[name] === o.wert ? "ring-2 ring-accent" : ""}`}>
          <span className="flex items-center gap-2">
            <input type="radio" name={name} value={o.wert} checked={p.werte[name] === o.wert} onChange={() => p.setze(name, o.wert)} />
            <span className="font-semibold">{o.titel}</span>
          </span>
          <span className="block text-sm text-muted">{o.text}</span>
        </label>
      ))}
      {p.fehler[name] && <p className="error" role="alert">{p.fehler[name]}</p>}
    </fieldset>
  );
}

function Auswahlfeld({ p, name, label, children, hint }: { p: SchrittProps; name: string; label: string; children: React.ReactNode; hint?: string }) {
  return (
    <Field name={name} label={label} error={p.fehler[name]} hint={hint}>
      <select className={FIELD_CONTROL} {...p.feld(name)}>{children}</select>
    </Field>
  );
}

export function SucheAssistent({ teams, min, minTag }: { teams: TeamOption[]; min: string; minTag: string }) {
  const [fensterZahl, setFensterZahl] = useState(1);
  const teamIds = useMemo(() => teams.map((t) => t.id), [teams]);
  const ersteStadt = teams[0] && (CITIES as readonly string[]).includes(teams[0].city) ? teams[0].city : CITIES[0];

  const schritte: AssistentSchritt[] = useMemo(() => {
    const alle: AssistentSchritt[] = [];
    if (teams.length > 1) {
      alle.push({
        id: "team",
        titel: "Für welches Team suchst du?",
        kurz: "Team",
        felder: SCHRITT_FELDER.team,
        pruefe: (w) => pruefeTeam(w, teamIds),
        render: (p) => (
          <Auswahlfeld p={p} name="teamId" label="Dein Team (du bist Captain)">
            {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </Auswahlfeld>
        ),
      });
    }
    alle.push(
      {
        id: "art",
        titel: "Fester Termin oder flexibel?",
        kurz: "Art",
        felder: SCHRITT_FELDER.art,
        pruefe: pruefeArt,
        render: (p) => (
          <Auswahl p={p} name="art" optionen={(["fest", "flexibel"] as const).map((a) => ({ wert: a, titel: ART_TEXT[a].titel, text: ART_TEXT[a].text }))} />
        ),
      },
      {
        id: "wann",
        titel: "Wann?",
        kurz: "Wann",
        felder: SCHRITT_FELDER.wann,
        pruefe: (w) => pruefeWann(w),
        render: (p) =>
          p.werte.art === "flexibel" ? (
            <div className="space-y-3">
              <p className="text-sm text-muted" data-testid="windows-hint">Ein Zeitfenster ist ein Tag mit einem Zeitraum (von/bis), in dem euer Team spielen kann. Die Uhrzeit klärt ihr danach mit dem Gegner in der Lobby.</p>
              {Array.from({ length: MAX_WINDOWS }, (_, k) => k + 1).filter((i) => i <= fensterZahl).map((i) => (
                <div key={i} className="grid grid-cols-3 gap-2">
                  <DateField label={i === 1 ? "Zeitfenster 1: Tag" : `Zeitfenster ${i} (optional): Tag`} min={minTag} ohneHinweis {...p.feld(`day${i}`)} error={p.fehler[`day${i}`]} />
                  <TimeField label="Von" ohneHinweis {...p.feld(`from${i}`)} error={p.fehler[`from${i}`]} />
                  <TimeField label="Bis" ohneHinweis {...p.feld(`to${i}`)} error={p.fehler[`to${i}`]} />
                </div>
              ))}
              {fensterZahl < MAX_WINDOWS && (
                <button type="button" className="text-sm text-accent-fg underline" onClick={() => setFensterZahl((n) => Math.min(n + 1, MAX_WINDOWS))}>
                  + Weiteres Zeitfenster anbieten
                </button>
              )}
              <Auswahlfeld p={p} name="durationMin" label="Dauer">
                <option value="60">60 Minuten</option>
                <option value="90">90 Minuten</option>
              </Auswahlfeld>
            </div>
          ) : (
            <div className="space-y-3">
              <DateTimeField label="Anstoß (deutsche Zeit)" min={min} required zusatz="Mindestens 24 Stunden im Voraus." {...p.feld("startsAt")} error={p.fehler.startsAt} />
              <Auswahlfeld p={p} name="durationMin" label="Dauer">
                <option value="60">60 Minuten</option>
                <option value="90">90 Minuten</option>
              </Auswahlfeld>
            </div>
          ),
      },
      {
        id: "wo",
        titel: "Wo und gegen wen?",
        kurz: "Gegner",
        felder: SCHRITT_FELDER.wo,
        pruefe: pruefeWo,
        render: (p) => (
          <div className="space-y-3">
            <Auswahlfeld p={p} name="city" label="Stadt">
              {CITIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </Auswahlfeld>
            {p.werte.art === "flexibel" ? (
              <div className="grid grid-cols-2 gap-3">
                <Auswahlfeld p={p} name="wantMin" label="Gesuchte Stärke von" hint={STAERKE_ERKLAERUNG}>
                  <option value="">egal</option>
                  {Object.entries(STRENGTH_LABELS).map(([v, l]) => <option key={v} value={v}>{v} – {l}</option>)}
                </Auswahlfeld>
                <Auswahlfeld p={p} name="wantMax" label="bis">
                  <option value="">egal</option>
                  {Object.entries(STRENGTH_LABELS).map(([v, l]) => <option key={v} value={v}>{v} – {l}</option>)}
                </Auswahlfeld>
              </div>
            ) : (
              <>
                <Auswahlfeld p={p} name="strength" label="Gesuchte Spielstärke des Gegners" hint={STAERKE_ERKLAERUNG}>
                  {Object.entries(STRENGTH_LABELS).map(([v, l]) => <option key={v} value={v}>{v} – {l}</option>)}
                </Auswahlfeld>
                <Auswahlfeld p={p} name="repeatWeeks" label="Wiederholen" hint="Legt für dieselbe Uhrzeit in den Folgewochen weitere Spielsuchen an.">
                  <option value="1">Nur dieses Spiel</option>
                  <option value="2">2 Wochen hintereinander</option>
                  <option value="3">3 Wochen hintereinander</option>
                  <option value="4">4 Wochen hintereinander</option>
                </Auswahlfeld>
              </>
            )}
          </div>
        ),
      },
      {
        id: "sicht",
        titel: "Wer darf es sehen?",
        kurz: "Sichtbar",
        felder: SCHRITT_FELDER.sicht,
        render: (p) => (
          <div className="space-y-3">
            {p.werte.art !== "flexibel" && (
              <Auswahlfeld p={p} name="visibility" label="Wer darf es sehen?">
                <option value="public">Alle sehen es in der Liste</option>
                <option value="private">Nur wer den Link bekommt</option>
              </Auswahlfeld>
            )}
            <Field name="note" label="Hinweis für andere Teams (optional)" error={p.fehler.note}>
              <textarea className={FIELD_CONTROL} rows={2} maxLength={200} placeholder="z. B. Halle, besondere Wünsche" {...p.feld("note")} />
            </Field>
          </div>
        ),
      },
      {
        id: "pruefen",
        titel: "Alles richtig?",
        kurz: "Prüfen",
        felder: teams.length > 1 ? [] : ["teamId"], // ohne Teamschritt gehört das einzige Team trotzdem zu den abgeschickten Feldern (der Baustein schickt nur Felder seiner Schritte)
        render: (p) => {
          const team = teams.find((t) => t.id === p.werte.teamId);
          const zeilen = zusammenfassung(p.werte, team?.name ?? "", staerkeText, formatDateTime);
          return (
            <dl className="card space-y-2" data-testid="suche-zusammenfassung">
              {zeilen.map((z, i) => (
                <div key={`${z.label}-${i}`} className="flex items-start justify-between gap-3">
                  <div>
                    <dt className="text-sm text-muted">{z.label}</dt>
                    <dd>{z.wert}</dd>
                  </div>
                  {p.geheZu && <button type="button" className="text-sm text-accent-fg underline" onClick={() => p.geheZu?.(z.schritt === "team" && teams.length < 2 ? "art" : z.schritt)}>Ändern</button>}
                </div>
              ))}
            </dl>
          );
        },
      },
    );
    return alle;
  }, [teams, teamIds, min, minTag, fensterZahl]);

  return (
    <Assistent
      id={SUCHE_ASSISTENT_ID}
      titel="Spiel suchen"
      schritte={schritte}
      anfangswerte={{ teamId: teams[0]?.id ?? "", durationMin: "60", city: ersteStadt, strength: String(teams[0]?.strength ?? 3), repeatWeeks: "1", visibility: "public" }}
      abschlussLabel="Spiel suchen"
      abschlussAction={sucheAssistentAction}
      browserZurueck
      erfolg={<p>Deine Suche ist angelegt.</p>}
    />
  );
}

