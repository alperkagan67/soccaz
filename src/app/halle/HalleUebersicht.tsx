import { StatusBadge, type BadgeStatus } from "@/components/ui/StatusBadge";
import { formatEuro } from "@/lib/money";
import { formatDateTime } from "@/lib/time";
import type { listVenuePayouts, HallStatus, ReportView, VenueBooking } from "@/server/venue-reporting";

// Vertrag 011 AC-5 (M3): Buchungen und Durchlaufgeld der eigenen Hallen, nur lesend. Die Daten kommen gefiltert aus venue-reporting (nur Hallen mit eigenem Zugang, keine Personendaten).
// "Durchlaufgeld (vorgemerkt)" ist kein Zahlungsversprechen; Wortlaut ENTWURF (Anwalt). Rechnungen folgen erst nach der Steuerberater-Freigabe (Backlog 256).

const ART = { teamspiel: "Teamspiel", privatspiel: "Privatspiel", turnier: "Turnier" } as const;
const STAND: Record<string, string> = {
  lobby: "In Planung",
  confirmed: "Bestätigt",
  played: "Gespielt",
  disputed: "Strittig",
  cancelled: "Abgesagt",
  registration: "Anmeldung läuft",
  payment: "Anmeldung geschlossen",
  running: "Läuft",
  finished: "Beendet",
};
const ZUSAGE: Record<HallStatus, { status: BadgeStatus; label: string }> = {
  zugesagt: { status: "ok", label: "Von dir zugesagt" },
  abgelehnt: { status: "danger", label: "Von dir abgelehnt" },
  offen: { status: "warn", label: "Zusage offen" },
  "keine-anfrage": { status: "neutral", label: "Keine Anfrage" },
};

/** "2026-12" -> "Dezember 2026" */
export function monatsName(monat: string): string {
  const [y, m] = monat.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString("de-DE", { month: "long", year: "numeric", timeZone: "UTC" });
}

const zeitraum = (monat: string | null, standard: string[]) => (monat ? monatsName(monat) : standard.map(monatsName).reverse().join(" und "));
const anzahl = (n: number, label: VenueBooking["countLabel"]) => `${n} ${label === "Teams" && n === 1 ? "Team" : label}`;

export function HalleUebersicht({ buchungen, auszahlungen, aus = false }: { buchungen: ReportView<VenueBooking>; auszahlungen: Awaited<ReturnType<typeof listVenuePayouts>>; /** Zahlungen AUS */ aus?: boolean }) {
  if (buchungen.venues.length === 0) return null;
  const mehrere = buchungen.venues.length > 1;
  const wann = zeitraum(buchungen.monat, buchungen.standard);
  // Zahlungen AUS (Backlog 434): ohne vorgemerktes Geld kein Abschnitt; vorhandene Posten (Altbestand) werden nie versteckt
  const mitDurchlaufgeld = !aus || auszahlungen.rows.length > 0;
  return (
    <div className="space-y-6" data-testid="halle-uebersicht">
      <form method="get" className="flex flex-wrap items-end gap-2">
        <div className="min-w-0 flex-1">
          <label className="label" htmlFor="monat">Zeitraum</label>
          <select id="monat" name="monat" className="field" defaultValue={buchungen.monat ?? ""}>
            <option value="">Aktueller und letzter Monat</option>
            {[...new Set([...(buchungen.monat ? [buchungen.monat] : []), ...buchungen.monate])].sort().reverse().map((m) => (
              <option key={m} value={m}>{monatsName(m)}</option>
            ))}
          </select>
        </div>
        <button type="submit" className="btn btn-ghost ui-focus !min-h-11 !px-4 text-sm">Anzeigen</button>
      </form>

      <section className="space-y-3" aria-labelledby="halle-buchungen">
        <h2 id="halle-buchungen" className="text-lg font-semibold">Buchungen</h2>
        <p className="text-sm text-muted">Spiele und Turniere an deiner Halle: {wann}.</p>
        {buchungen.rows.length === 0 ? (
          <p className="card text-muted" data-testid="keine-buchungen">Keine Buchungen in diesem Zeitraum.</p>
        ) : (
          <ul className="space-y-3">
            {buchungen.rows.map((b) => (
              <li key={b.matchId ?? b.tournamentId} className="card space-y-2" data-testid="halle-buchung">
                <h3 className="font-semibold break-words">{b.title}</h3>
                <p className="text-sm">
                  <time dateTime={b.startsAt.toISOString()}>{formatDateTime(b.startsAt)} Uhr</time>
                  {b.durationMin ? ` · ${b.durationMin} Minuten` : ""}
                  <span className="block text-muted">
                    {ART[b.kind]} · {anzahl(b.count, b.countLabel)}
                    {b.rentCents !== null ? ` · Hallenmiete ${formatEuro(b.rentCents)}` : ""}
                    {mehrere ? ` · ${b.venueName}` : ""}
                  </span>
                </p>
                <p className="flex flex-wrap gap-2">
                  <StatusBadge status={b.status === "cancelled" ? "danger" : "info"} label={STAND[b.status] ?? b.status} />
                  <StatusBadge status={ZUSAGE[b.hall].status} label={ZUSAGE[b.hall].label} />
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      {mitDurchlaufgeld && (
      <section className="space-y-3" aria-labelledby="halle-durchlaufgeld">
        <h2 id="halle-durchlaufgeld" className="text-lg font-semibold">Durchlaufgeld (vorgemerkt)</h2>
        <p className="text-sm text-pretty text-muted">Für deine Halle eingezogene Anteile abzüglich Provision, Bonus und Erstattungen: {wann}. Vorgemerkt heißt: noch nicht ausgezahlt.</p>
        {auszahlungen.rows.length === 0 ? (
          <p className="card text-muted" data-testid="kein-durchlaufgeld">In diesem Zeitraum ist nichts vorgemerkt.</p>
        ) : (
          <>
            <p className="card flex flex-wrap items-baseline justify-between gap-2" data-testid="durchlaufgeld-summe">
              <span>Summe vorgemerkt</span>
              <strong className="tabular-nums">{formatEuro(auszahlungen.totalNetCents)}</strong>
            </p>
            <ul className="space-y-3">
              {auszahlungen.rows.map((a) => (
                <li key={a.matchId ?? a.tournamentId} className="card space-y-2" data-testid="halle-durchlauf">
                  <h3 className="font-semibold break-words">{a.title}</h3>
                  <p className="text-sm text-muted">
                    <time dateTime={a.startsAt.toISOString()}>{formatDateTime(a.startsAt)} Uhr</time>
                    {mehrere ? ` · ${a.venueName}` : ""}
                  </p>
                  <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm tabular-nums">
                    <dt>Eingezogen</dt>
                    <dd className="text-right">{formatEuro(a.creditedCents)}</dd>
                    <dt>Abgezogen</dt>
                    <dd className="text-right">{formatEuro(a.deductedCents)}</dd>
                    <dt className="font-semibold">Vorgemerkt</dt>
                    <dd className="text-right font-semibold">{formatEuro(a.netCents)}</dd>
                  </dl>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
      )}
    </div>
  );
}
