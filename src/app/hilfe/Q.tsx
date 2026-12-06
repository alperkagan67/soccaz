import { frageSichtbar, type HilfeBereich } from "@/lib/hilfe-sichtbar";

/** Eine Frage der Hilfe. `bereich`: der Pfad, den die Antwort beschreibt ("offen" = allgemein). In der Betriebsart TURNIER_ONLY fehlen Fragen zu gesperrten Bereichen (src/lib/hilfe-sichtbar.ts). */
export function Q({ q, bereich, children }: { q: string; bereich: HilfeBereich; children: React.ReactNode }) {
  if (!frageSichtbar(bereich)) return null;
  return (
    <details className="card group">
      <summary className="min-h-11 cursor-pointer content-center font-semibold">{q}</summary>
      <div className="mt-2 space-y-2 text-sm text-muted">{children}</div>
    </details>
  );
}
