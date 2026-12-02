"use client";

// Hinweis auf dem EIGENEN Profil (Bestandskonten, solange keine Wahl getroffen ist): "Möchtest du dein Profil auch für Gäste sichtbar machen?" mit der Wahl direkt hier (Erstnutzer-Kriterium: höchstens 3 Schritte:
// Profil öffnen, Häkchen "mindestens 18", "Ja"; "Nein" geht in zwei). Das Häkchen wird nicht gespeichert. Die Regeln prüft der Server (setzeGastProfil).
import { useState } from "react";
import { useFormAction } from "@/components/useFormAction";
import { GAST_SICHT_TEXT } from "@/lib/profil-gast";
import { gastProfilWahlAction } from "@/server/account-actions";

export function GastProfilHinweis() {
  const { state, pending, onSubmit, formAction } = useFormAction(gastProfilWahlAction);
  const [ja18, setJa18] = useState(false);
  return (
    <form action={formAction} onSubmit={onSubmit} className="card space-y-3 text-sm" data-testid="gast-profil-hinweis">
      <p className="font-semibold">Möchtest du dein Profil auch für Gäste sichtbar machen?</p>
      <p className="text-muted">Gäste sind Besucher ohne Anmeldung. Sie sehen dann {GAST_SICHT_TEXT}. Du kannst das jederzeit in den Einstellungen ändern.</p>
      <label className="flex min-h-11 items-start gap-2">
        <input type="checkbox" name="ueber18" className="mt-1 size-5" checked={ja18} onChange={(e) => setJa18(e.target.checked)} />
        <span>
          Ich bin mindestens 18 Jahre alt.
          <span className="block text-xs text-muted">Das Häkchen wird nicht gespeichert. Es ist nötig, damit dein Profil für Gäste sichtbar werden kann.</span>
        </span>
      </label>
      <div className="flex flex-wrap gap-2">
        <button type="submit" name="gastProfil" value="ja" className="btn btn-primary" disabled={pending}>
          Ja, auch für Gäste sichtbar
        </button>
        <button type="submit" name="gastProfil" value="nein" className="btn btn-ghost" disabled={pending}>
          Nein, danke
        </button>
      </div>
      {state?.error && (
        <p className="error" role="alert">
          {state.error}
        </p>
      )}
    </form>
  );
}
