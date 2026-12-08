import { LookKopf, LookMeldung, LookStatus, LookZeile } from "@/components/look/LookBausteine";
import { formatDateTime } from "@/lib/time";

// L9 Admin im neuen Look: Übersicht (nur Darstellung). Daten und Texte kommen unverändert von der Seite (src/app/admin/page.tsx); hier entsteht nichts Neues.
export type AdminAufgaben = {
  disputed: { matchId: string; homeName: string; awayName: string; startsAt: Date; homeScore: number | null; awayScore: number | null; reason: string | null }[];
  refunds: { id: string; name: string; n: number }[];
  stale: { matchId: string; homeName: string; awayName: string; startsAt: Date }[];
};

export function AdminUebersichtLook({ aufgaben, stats }: { aufgaben: AdminAufgaben; stats: readonly (readonly [string, number])[] }) {
  const { disputed, refunds, stale } = aufgaben;
  const offen = disputed.length + refunds.length + stale.length;
  return (
    <div className="space-y-6" data-testid="admin-uebersicht-look">
      <LookKopf standLabel="Dein Stand" titel="Admin" meta={offen === 0 ? undefined : `${offen} ${offen === 1 ? "Aufgabe" : "Aufgaben"} offen`} />

      <section className="space-y-3" aria-label="Aufgaben">
        <h2 className="lk-abschnitt">Aufgaben</h2>
        {offen === 0 ? (
          <LookMeldung art="empty" titel="Nichts zu tun." grund="Es gibt keine Streitfälle, keine gescheiterten Erstattungen und keine Spiele ohne Ergebnis." />
        ) : (
          <ul className="lk-liste space-y-2">
            {disputed.map((d) => (
              <li key={d.matchId}>
                <LookZeile
                  href={`/spiele/${d.matchId}`}
                  titel={`Streitfall: ${d.homeName} gegen ${d.awayName}`}
                  meta={`${formatDateTime(d.startsAt)} Uhr · gemeldet ${d.homeScore ?? "–"}:${d.awayScore ?? "–"}${d.reason ? ` · „${d.reason}“` : ""}`}
                  status={<LookStatus ton="danger" label="Streitfall" />}
                />
              </li>
            ))}
            {refunds.map((t) => (
              <li key={t.id} data-testid="aufgabe-turnier-erstattung">
                <LookZeile
                  href={`/admin/finanzen/turnier/${t.id}`}
                  titel={`Erstattung gescheitert: ${t.name}`}
                  meta={`${t.n === 1 ? "1 Erstattung" : `${t.n} Erstattungen`} an Spieler nicht durchgegangen: neu versuchen oder mit Grund abschließen.`}
                  status={<LookStatus ton="danger" label="Erstattung" />}
                />
              </li>
            ))}
            {stale.map((s) => (
              <li key={s.matchId}>
                <LookZeile
                  href={`/spiele/${s.matchId}`}
                  titel={`Ohne Ergebnis: ${s.homeName} gegen ${s.awayName}`}
                  meta={`Anstoß ${formatDateTime(s.startsAt)} Uhr, seit über 6 Stunden kein Ergebnis gemeldet.`}
                  status={<LookStatus ton="warn" label="Ohne Ergebnis" />}
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="Zahlen" className="space-y-3">
        <h2 className="lk-abschnitt">Zahlen</h2>
        <dl className="lk-admin-zahlen">
          {stats.map(([label, value]) => (
            <div key={label} className="lk-karte">
              <dt className="lk-text">{label}</dt>
              <dd className="lk-zahlen-wert">{value}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
