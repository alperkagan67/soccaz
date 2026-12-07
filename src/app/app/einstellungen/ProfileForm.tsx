"use client";

import { useState } from "react";
import { positionAnzeige } from "@/lib/position-anzeige";
import { FieldError, SubmitButton } from "@/components/FormBits";
import { useFormAction } from "@/components/useFormAction";
import { ACCENTS, FEET, type AccentKey } from "@/lib/profile-options";
import { GAST_SICHT_TEXT } from "@/lib/profil-gast";
import { CITIES } from "@/lib/validation";
import { deleteAccountAction, updateProfileAction } from "@/server/account-actions";

const POSITIONS = ["Torwart", "Abwehr", "Mittelfeld", "Angriff", "Flexibel"];

export type GamerProfile = { nickname: string | null; accentColor: string | null; shirtNumber: number | null; favoriteClub: string | null; strongFoot: string | null };

export function ProfileForm({ name, city, position, profilePublic, inRanglisten, gastSichtbar, gastEntschieden, bio, gamer }: { name: string; city: string | null; position: string | null; profilePublic: boolean; inRanglisten: boolean; gastSichtbar: boolean; gastEntschieden: boolean; bio: string | null; gamer: GamerProfile }) {
  const { state, pending, onSubmit, formAction } = useFormAction(updateProfileAction);
  // Wahl "für Gäste sichtbar": bei Bestandskonten ohne Wahl nichts vorausgewählt; das Häkchen "mindestens 18" erscheint nur beim Einschalten (nicht gespeichert)
  const [gast, setGast] = useState(gastEntschieden || gastSichtbar ? (gastSichtbar ? "ja" : "nein") : "");
  // "In Ranglisten anzeigen": das Wieder-Einschalten verlangt "mindestens 18" (das Alter ist nirgends gespeichert; das Häkchen auch nicht)
  const [rang, setRang] = useState(inRanglisten);
  const rangBraucht18 = rang && !inRanglisten && !(gast === "ja" && !gastSichtbar); // dasselbe Häkchen bedient die Gäste-Wahl, wenn sie gerade eingeschaltet wird
  return (
    <form action={formAction} onSubmit={onSubmit} className="card space-y-3">
      <div>
        <label className="label" htmlFor="name">Name</label>
        <input id="name" name="name" defaultValue={name} required minLength={2} maxLength={60} className="field" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label" htmlFor="city">Stadt</label>
          <select id="city" name="city" defaultValue={city ?? CITIES[0]} className="field">
            {CITIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="position">Position</label>
          <select id="position" name="position" defaultValue={position ?? "Flexibel"} className="field">
            {POSITIONS.map((p) => (
              <option key={p} value={p}>{positionAnzeige(p)}</option>
            ))}
          </select>
        </div>
      </div>
      <fieldset className="space-y-3 rounded-lg border border-line p-3">
        <legend className="px-1 text-sm font-semibold">Dein Spielerprofil</legend>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="nickname">Spitzname</label>
            <input id="nickname" name="nickname" defaultValue={gamer.nickname ?? ""} maxLength={24} className="field" placeholder="z. B. Der Hammer" />
          </div>
          <div>
            <label className="label" htmlFor="shirtNumber">Rückennummer</label>
            <input id="shirtNumber" name="shirtNumber" type="number" min={1} max={99} defaultValue={gamer.shirtNumber ?? ""} className="field" />
          </div>
          <div>
            <label className="label" htmlFor="strongFoot">Starker Fuß</label>
            <select id="strongFoot" name="strongFoot" defaultValue={gamer.strongFoot ?? ""} className="field">
              <option value="">keine Angabe</option>
              {FEET.map((f) => (
                <option key={f}>{f}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="favoriteClub">Lieblingsverein</label>
            <input id="favoriteClub" name="favoriteClub" defaultValue={gamer.favoriteClub ?? ""} maxLength={40} className="field" />
          </div>
        </div>
        <div>
          <span className="label">Profilfarbe</span>
          <div className="flex flex-wrap gap-3" role="radiogroup" aria-label="Profilfarbe">
            {(Object.keys(ACCENTS) as AccentKey[]).map((key) => (
              <label key={key} className="flex cursor-pointer items-center gap-1 text-sm" title={ACCENTS[key].label}>
                <input type="radio" name="accentColor" value={key} defaultChecked={(gamer.accentColor ?? "green") === key} className="sr-only peer" />
                <span className="size-7 rounded-full border-2 border-transparent peer-checked:border-white peer-focus-visible:outline peer-focus-visible:outline-2" style={{ background: ACCENTS[key].css }} />
                <span className="sr-only">{ACCENTS[key].label}</span>
              </label>
            ))}
          </div>
        </div>
      </fieldset>
      <div>
        <label className="label" htmlFor="bio">Steckbrief (optional)</label>
        <textarea id="bio" name="bio" rows={3} maxLength={280} defaultValue={bio ?? ""} className="field" placeholder="z. B. Spiele seit 10 Jahren Hallenfußball, am liebsten im Sturm." />
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="profilePublic" defaultChecked={profilePublic} className="mt-1" />
        <span>
          Für angemeldete Mitglieder sichtbar
          <span className="block text-xs text-muted">Andere angemeldete Mitglieder sehen Name, Statistik, Abzeichen und Teams. Dein Geburtsdatum und deine E-Mail sieht niemand. Gäste sehen dein Profil nur, wenn du es unten ausdrücklich erlaubst.</span>
        </span>
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input type="hidden" name="rankingsFeld" value="1" />
        <input type="checkbox" name="inRanglisten" checked={rang} onChange={(e) => setRang(e.target.checked)} className="mt-1" data-testid="in-ranglisten" />
        <span>
          In Ranglisten anzeigen
          <span className="block text-xs text-muted">Dein Name steht dann mit Wertung, Spielen und Toren in den Spieler- und Ranglisten der Plattform, bei privatem Profil ohne Link zu deinem Profil. Ausgeschaltet fehlst du dort.</span>
        </span>
      </label>
      {rangBraucht18 && (
        <label className="flex items-start gap-2 text-sm" data-testid="rang-18">
          <input type="checkbox" name="ueber18" className="mt-1" />
          <span>
            Ich bin mindestens 18 Jahre alt.
            <span className="block text-xs text-muted">Das Häkchen wird nicht gespeichert. Es ist nötig, um dich wieder in die Ranglisten aufzunehmen.</span>
          </span>
        </label>
      )}
      <fieldset className="space-y-2" id="gast-profil" data-testid="gast-profil">
        <legend className="label">Auch für Gäste sichtbar?</legend>
        <p className="text-sm text-muted">Gäste sind Besucher ohne Anmeldung. Sie sehen dann {GAST_SICHT_TEXT}. Du kannst das jederzeit ändern. Das geht nur, wenn dein Profil auch für angemeldete Mitglieder sichtbar ist.</p>
        {!gastEntschieden && !gastSichtbar && <p className="text-sm font-medium" data-testid="gast-profil-frage">Möchtest du dein Profil auch für Gäste sichtbar machen?</p>}
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="radio" name="gastProfil" value="ja" checked={gast === "ja"} onChange={() => setGast("ja")} />
          Ja, auch ohne Anmeldung sichtbar
        </label>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="radio" name="gastProfil" value="nein" checked={gast === "nein"} onChange={() => setGast("nein")} />
          Nein, nur für angemeldete Mitglieder
        </label>
        {gast === "ja" && !gastSichtbar && (
          <label className="flex items-start gap-2 text-sm" data-testid="gast-profil-18">
            <input type="checkbox" name="ueber18" className="mt-1" />
            <span>
              Ich bin mindestens 18 Jahre alt.
              <span className="block text-xs text-muted">Das Häkchen wird nicht gespeichert. Es ist nötig, damit dein Profil für Gäste sichtbar werden kann.</span>
            </span>
          </label>
        )}
      </fieldset>
      <SubmitButton pending={pending}>Profil speichern</SubmitButton>
      {state?.error && <FieldError message={state.error} />}
      {state?.ok && <p className="text-sm text-accent-fg" role="status">Gespeichert.</p>}
    </form>
  );
}

export function DeleteAccountForm() {
  const { state, pending, onSubmit, formAction } = useFormAction(deleteAccountAction);
  return (
    <form action={formAction} onSubmit={onSubmit} className="card space-y-3">
      <p className="text-sm text-muted">
        Beim Löschen entfernen wir deine persönlichen Daten, Kommentare, Abzeichen und Statistik. Gespielte Spiele und Buchungen bleiben ohne deinen Namen erhalten. Das lässt sich nicht rückgängig machen.
      </p>
      <div>
        <label className="label" htmlFor="confirm">Tippe LÖSCHEN zur Bestätigung</label>
        <input id="confirm" name="confirm" autoComplete="off" className="field" />
      </div>
      <SubmitButton pending={pending} className="btn btn-danger w-full">
        Konto endgültig löschen
      </SubmitButton>
      {state?.error && <FieldError message={state.error} />}
    </form>
  );
}
