"use client";

// Hinweis auf dem EIGENEN Profil (Bestandskonten, solange keine Wahl getroffen ist): "Möchtest du dein Profil auch für Gäste sichtbar machen?" mit der Wahl direkt hier (Erstnutzer-Kriterium: höchstens 3 Schritte:
// Profil öffnen, Häkchen "mindestens 18", "Ja"; "Nein" geht in zwei). Das Häkchen wird nicht gespeichert. Die Regeln prüft der Server (setzeGastProfil).
// Nach der Wahl bleibt der Kasten als Bestätigung stehen (sonst verschwände er still); eine Fehlermeldung steht ÜBER den Knöpfen und bekommt den Fokus (auf dem Handy liegt die untere Leiste sonst darüber).
import { useEffect, useRef, useState } from "react";
import { useFormAction } from "@/components/useFormAction";
import { GAST_SICHT_TEXT } from "@/lib/profil-gast";
import { gastProfilWahlAction } from "@/server/account-actions";

export function GastProfilHinweis({ entschieden }: { entschieden: boolean }) {
  const { state, pending, onSubmit, formAction } = useFormAction(gastProfilWahlAction);
  const [ja18, setJa18] = useState(false);
  const [gewaehlt, setGewaehlt] = useState<"ja" | "nein" | null>(null);
  const letzte = useRef<"ja" | "nein" | null>(null);
  const fehlerRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (state?.ok && letzte.current) setGewaehlt(letzte.current);
  }, [state]);
  useEffect(() => {
    if (state?.error) fehlerRef.current?.focus({ preventScroll: false });
  }, [state]);

  if (gewaehlt) {
    return (
      <p className="card text-sm" role="status" data-testid="gast-profil-bestaetigung">
        {gewaehlt === "ja"
          ? "Dein Profil ist jetzt für Gäste sichtbar. Du kannst das jederzeit in den Einstellungen ändern."
          : "Du hast Nein gewählt: Dein Profil bleibt nur für angemeldete Mitglieder sichtbar. Du kannst das jederzeit in den Einstellungen ändern."}
      </p>
    );
  }
  if (entschieden) return null; // schon gewählt (frühere Sitzung): kein Hinweis mehr

  return (
    <form
      action={formAction}
      onSubmit={(e) => {
        const wert = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value");
        letzte.current = wert === "ja" ? "ja" : wert === "nein" ? "nein" : null;
        onSubmit(e);
      }}
      className="card space-y-3 text-sm"
      data-testid="gast-profil-hinweis"
    >
      <p className="font-semibold">Möchtest du dein Profil auch für Gäste sichtbar machen?</p>
      <p className="text-muted">Gäste sind Besucher ohne Anmeldung. Sie sehen dann {GAST_SICHT_TEXT}. Du kannst das jederzeit in den Einstellungen ändern.</p>
      <label className="flex min-h-11 items-start gap-2">
        <input type="checkbox" name="ueber18" className="mt-1 size-5" checked={ja18} onChange={(e) => setJa18(e.target.checked)} />
        <span>
          Ich bin mindestens 18 Jahre alt.
          <span className="block text-xs text-muted">Das Häkchen wird nicht gespeichert. Es ist nötig, damit dein Profil für Gäste sichtbar werden kann.</span>
        </span>
      </label>
      {state?.error && (
        <p ref={fehlerRef} tabIndex={-1} className="error scroll-mb-24" role="alert">
          {state.error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" name="gastProfil" value="ja" className="btn btn-primary" disabled={pending}>
          Ja, auch für Gäste sichtbar
        </button>
        <button type="submit" name="gastProfil" value="nein" className="btn btn-ghost" disabled={pending}>
          Nein, danke
        </button>
      </div>
    </form>
  );
}
