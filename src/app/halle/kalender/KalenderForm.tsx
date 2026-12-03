"use client";

// Öffnungszeiten je Wochentag und neue Sperrzeit (Vertrag 011 AC-12). Bestehende Bausteine: Form (Fehler am Feld, Eingaben bleiben), Field. Der Server prüft alles noch einmal.
import { useEffect, useState } from "react";
import { Field, FIELD_CONTROL } from "@/components/ui/Field";
import { Form } from "@/components/ui/Form";
import { istVorschlag, montagZeiten, VORSCHLAG_HINWEIS, werktageUebernommen, WERKTAGE_HINWEIS, WERKTAGE_TASTE, WOCHENTAGE } from "@/lib/halle-kalender";
import type { ActionState } from "@/lib/validation";

type Aktion = (prev: ActionState, formData: FormData) => Promise<ActionState>;
export type Tag = { weekday: number; offen: boolean; von: string; bis: string };

/** Ein Wochentag: Von und Bis erscheinen erst mit dem Haken (ein geschlossener Tag zeigt keine Zeiten; ohne Haken werden sie auch nicht gesendet). */
function TagZeile({ t, uid, onChange }: { t: Tag; uid: string; onChange: (neu: Partial<Tag>) => void }) {
  return (
    <fieldset className="space-y-2 rounded-[10px] border border-line p-3" data-testid={`tag-${t.weekday}`}>
      <legend className="sr-only">{WOCHENTAGE[t.weekday - 1]}</legend>
      <label className="flex min-h-[var(--tap)] cursor-pointer items-center gap-3">
        <input type="checkbox" name={`open-${t.weekday}`} checked={t.offen} onChange={(e) => onChange({ offen: e.target.checked })} id={`open-${uid}-${t.weekday}`} className="h-5 w-5" />
        <span className="text-base font-semibold">{WOCHENTAGE[t.weekday - 1]} geöffnet</span>
      </label>
      {t.offen && (
        <div className="grid grid-cols-2 gap-3">
          <Field name={`von-${t.weekday}`} label="Von">
            <input id={`von-${uid}-${t.weekday}`} type="time" step={900} value={t.von} onChange={(e) => onChange({ von: e.target.value })} className={FIELD_CONTROL} />
          </Field>
          <Field name={`bis-${t.weekday}`} label="Bis">
            <input id={`bis-${uid}-${t.weekday}`} type="time" step={900} value={t.bis} onChange={(e) => onChange({ bis: e.target.value })} className={FIELD_CONTROL} />
          </Field>
        </div>
      )}
      {t.offen && istVorschlag(t.von, t.bis) && <p className="text-sm text-muted" data-testid={`vorschlag-${t.weekday}`}>{VORSCHLAG_HINWEIS}</p>}
    </fieldset>
  );
}

export function OeffnungszeitenForm({ action, tage: start, uid }: { action: Aktion; tage: Tag[]; uid: string }) {
  const [tage, setTage] = useState(start);
  const [meldung, setMeldung] = useState<string | null>(null);
  const [ungespeichert, setUngespeichert] = useState(false); // seit dem letzten Speichern geändert: die alte Meldung "Gespeichert." gilt nicht mehr
  const aendere = (weekday: number, neu: Partial<Tag>) => {
    setTage((alt) => alt.map((t) => (t.weekday === weekday ? { ...t, ...neu } : t)));
    setMeldung(null);
    setUngespeichert(true);
  };
  // Beim Absenden gilt die Meldung "Noch nicht gespeichert" nicht mehr; das Ergebnis meldet das Formular selbst
  useEffect(() => {
    const form = (document.getElementById(`open-${uid}-1`) as HTMLInputElement | null)?.form;
    if (!form) return;
    const beimAbsenden = () => {
      setMeldung(null);
      setUngespeichert(false);
    };
    form.addEventListener("submit", beimAbsenden);
    return () => form.removeEventListener("submit", beimAbsenden);
  }, [uid]);
  const montag = tage.find((t) => t.weekday === 1)!;
  const zeiten = montagZeiten(montag.offen, montag.von, montag.bis);
  const uebernehmen = () => {
    if (!zeiten) return;
    setTage((alt) => alt.map((t) => (t.weekday >= 2 && t.weekday <= 5 ? { ...t, offen: true, von: zeiten.von, bis: zeiten.bis } : t)));
    setMeldung(werktageUebernommen(zeiten.von, zeiten.bis, "Noch nicht gespeichert: Jetzt „Öffnungszeiten speichern“ wählen."));
    setUngespeichert(true);
  };
  return (
    <Form action={action} submitLabel="Öffnungszeiten speichern" keepOnSuccess successText={ungespeichert ? "" : "Gespeichert."}>
      <div className="space-y-3">
        {tage.map((t) => (
          <div key={t.weekday} className="space-y-3">
            <TagZeile t={t} uid={uid} onChange={(neu) => aendere(t.weekday, neu)} />
            {t.weekday === 1 && zeiten && (
              <div className="space-y-1" data-testid="werktage-uebernehmen">
                <button type="button" className="btn btn-ghost" aria-describedby={`werktage-hinweis-${uid}`} onClick={uebernehmen} data-testid="werktage-taste">
                  {WERKTAGE_TASTE}
                </button>
                <p id={`werktage-hinweis-${uid}`} className="text-xs text-muted">
                  {WERKTAGE_HINWEIS}
                </p>
              </div>
            )}
          </div>
        ))}
      </div>
      <div role="status" data-testid="werktage-meldung" className="text-sm font-semibold">
        {meldung && (
          <p>
            <span aria-hidden>✓ </span>
            {meldung}
          </p>
        )}
      </div>
    </Form>
  );
}

export function SperrzeitForm({ action, uid }: { action: Aktion; uid: string }) {
  return (
    <Form action={action} submitLabel="Sperrzeit eintragen" successText="Eingetragen.">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field name="von" label="Von">
          <input id={`sperre-von-${uid}`} type="datetime-local" step={900} className={FIELD_CONTROL} />
        </Field>
        <Field name="bis" label="Bis">
          <input id={`sperre-bis-${uid}`} type="datetime-local" step={900} className={FIELD_CONTROL} />
        </Field>
      </div>
    </Form>
  );
}
