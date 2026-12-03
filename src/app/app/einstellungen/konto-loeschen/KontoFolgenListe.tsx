import Link from "next/link";
import type { KontoFolgen, TeamFolge } from "@/server/konto-folgen";

// T7 B: was beim Löschen passiert und was noch im Weg steht, VOR dem Tippen. Reine Darstellung; maßgeblich bleibt die Prüfung beim Löschen selbst.
const FOLGE: Record<TeamFolge, string> = {
  aufgeloest: "wird aufgelöst, weil du das einzige Mitglied bist",
  verlassen: "du verlässt das Team, es bleibt bestehen",
  "erst-uebergeben": "mache zuerst jemanden zum Admin",
};
const LINK = "inline-flex min-h-11 items-center text-accent-fg underline";

export function KontoFolgenListe({ folgen }: { folgen: KontoFolgen | null }) {
  if (!folgen) {
    return (
      <p className="text-sm text-muted" data-testid="folgen-nicht-verfuegbar">
        Die Vorschau ist gerade nicht verfügbar. Du kannst dein Konto trotzdem löschen; vorher wird alles geprüft.
      </p>
    );
  }
  return (
    <>
      {folgen.hindernisse.length > 0 && (
        <div className="space-y-2" data-testid="folgen-hindernisse">
          <h2 className="text-lg font-semibold">Vorher noch zu erledigen</h2>
          <ul className="space-y-2 text-sm">
            {folgen.hindernisse.map((h) => (
              <li key={h.text}>
                <p>{h.text}</p>
                {h.weg && (
                  <Link href={h.weg.href} className={LINK}>
                    {h.weg.label}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {folgen.teams.length > 0 && (
        <div className="space-y-2" data-testid="folgen-teams">
          <h2 className="text-lg font-semibold">Deine Teams</h2>
          <ul className="space-y-2 text-sm">
            {folgen.teams.map((t) => (
              <li key={t.slug}>
                <Link href={`/teams/${t.slug}`} className={LINK}>
                  {t.name}
                </Link>
                <p>{FOLGE[t.folge]}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
