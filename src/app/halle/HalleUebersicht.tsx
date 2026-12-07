import { StatusBadge, type BadgeStatus } from "@/components/ui/StatusBadge";
import { translator, type Locale, type MessageKey, type Translator } from "@/lib/i18n";
import { formatEuro } from "@/lib/money";
import { formatDateTime } from "@/lib/time";
import { getLocale } from "@/server/locale";
import type { listVenuePayouts, HallStatus, ReportView, VenueBooking } from "@/server/venue-reporting";

// Vertrag 011 AC-5 (M3): Buchungen und Durchlaufgeld der eigenen Hallen, nur lesend. Die Daten kommen gefiltert aus venue-reporting (nur Hallen mit eigenem Zugang, keine Personendaten).
// "Durchlaufgeld (vorgemerkt)" ist kein Zahlungsversprechen; Wortlaut ENTWURF (Anwalt). Rechnungen folgen erst nach der Steuerberater-Freigabe (Backlog 256).

const STAND_SCHLUESSEL = ["lobby", "confirmed", "played", "disputed", "cancelled", "registration", "payment", "running", "finished"];
const ZUSAGE: Record<HallStatus, BadgeStatus> = { zugesagt: "ok", abgelehnt: "danger", offen: "warn", "keine-anfrage": "neutral" };

/** "2026-12" -> "Dezember 2026" */
export function monatsName(monat: string, locale: Locale = "de"): string {
  const [y, m] = monat.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString(locale === "en" ? "en-GB" : "de-DE", { month: "long", year: "numeric", timeZone: "UTC" });
}

const zeitraum = (t: Translator, locale: Locale, monat: string | null, standard: string[]) => (monat ? monatsName(monat, locale) : standard.map((m) => monatsName(m, locale)).reverse().join(t("halle.uebersicht.und")));
const anzahl = (t: Translator, n: number, label: VenueBooking["countLabel"]) => (label === "Teams" ? t(n === 1 ? "halle.uebersicht.team" : "halle.uebersicht.teams", { n }) : t(n === 1 ? "halle.uebersicht.einSpieler" : "halle.uebersicht.spieler", { n }));

type Props = { buchungen: ReportView<VenueBooking>; auszahlungen: Awaited<ReturnType<typeof listVenuePayouts>>; /** Zahlungen AUS */ aus?: boolean; /** Sprache (Standard Deutsch) */ locale?: Locale };

/** Die Übersicht in der Sprache der Person (Cookie): die Seite ruft sie unverändert auf. */
export async function HalleUebersicht(props: Omit<Props, "locale">) {
  return <HalleUebersichtAnsicht {...props} locale={await getLocale()} />;
}

export function HalleUebersichtAnsicht({ buchungen, auszahlungen, aus = false, locale = "de" }: Props) {
  if (buchungen.venues.length === 0) return null;
  const t = translator(locale);
  const uhr = (d: Date) => t("halle.uebersicht.uhr", { zeit: formatDateTime(d, locale) });
  const mehrere = buchungen.venues.length > 1;
  const wann = zeitraum(t, locale, buchungen.monat, buchungen.standard);
  // Zahlungen AUS (Backlog 434): ohne vorgemerktes Geld kein Abschnitt; vorhandene Posten (Altbestand) werden nie versteckt
  const mitDurchlaufgeld = !aus || auszahlungen.rows.length > 0;
  return (
    <div className="space-y-6" data-testid="halle-uebersicht">
      <form method="get" className="flex flex-wrap items-end gap-2">
        <div className="min-w-0 flex-1">
          <label className="label" htmlFor="monat">{t("halle.uebersicht.zeitraum")}</label>
          <select id="monat" name="monat" className="field" defaultValue={buchungen.monat ?? ""}>
            <option value="">{t("halle.uebersicht.aktuell")}</option>
            {[...new Set([...(buchungen.monat ? [buchungen.monat] : []), ...buchungen.monate])].sort().reverse().map((m) => (
              <option key={m} value={m}>{monatsName(m, locale)}</option>
            ))}
          </select>
        </div>
        <button type="submit" className="btn btn-ghost ui-focus !min-h-11 !px-4 text-sm">{t("halle.uebersicht.anzeigen")}</button>
      </form>

      <section className="space-y-3" aria-labelledby="halle-buchungen">
        <h2 id="halle-buchungen" className="text-lg font-semibold">{t("halle.uebersicht.buchungen")}</h2>
        <p className="text-sm text-muted">{t("halle.uebersicht.buchungenLead", { wann })}</p>
        {buchungen.rows.length === 0 ? (
          <p className="card text-muted" data-testid="keine-buchungen">{t("halle.uebersicht.keineBuchungen")}</p>
        ) : (
          <ul className="space-y-3">
            {buchungen.rows.map((b) => (
              <li key={b.matchId ?? b.tournamentId} className="card space-y-2" data-testid="halle-buchung">
                <h3 className="font-semibold break-words">{b.teams ? t("halle.uebersicht.vs", { home: b.teams[0], away: b.teams[1] }) : b.title}</h3>
                <p className="text-sm">
                  <time dateTime={b.startsAt.toISOString()}>{uhr(b.startsAt)}</time>
                  {b.durationMin ? ` · ${t("halle.uebersicht.minuten", { n: b.durationMin })}` : ""}
                  <span className="block text-muted">
                    {t(`halle.uebersicht.art.${b.kind}` as MessageKey)} · {anzahl(t, b.count, b.countLabel)}
                    {b.rentCents !== null ? ` · ${t("halle.uebersicht.miete", { betrag: formatEuro(b.rentCents, locale) })}` : ""}
                    {mehrere ? ` · ${b.venueName}` : ""}
                  </span>
                </p>
                <p className="flex flex-wrap gap-2">
                  <StatusBadge status={b.status === "cancelled" ? "danger" : "info"} label={STAND_SCHLUESSEL.includes(b.status) ? t(`halle.uebersicht.stand.${b.status}` as MessageKey) : b.status} />
                  <StatusBadge status={ZUSAGE[b.hall]} label={t(`halle.uebersicht.zusage.${b.hall}` as MessageKey)} />
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      {mitDurchlaufgeld && (
      <section className="space-y-3" aria-labelledby="halle-durchlaufgeld">
        <h2 id="halle-durchlaufgeld" className="text-lg font-semibold">{t("halle.uebersicht.durchlaufgeld")}</h2>
        <p className="text-sm text-pretty text-muted">{t("halle.uebersicht.durchlaufgeldLead", { wann })}</p>
        {auszahlungen.rows.length === 0 ? (
          <p className="card text-muted" data-testid="kein-durchlaufgeld">{t("halle.uebersicht.keinDurchlaufgeld")}</p>
        ) : (
          <>
            <p className="card flex flex-wrap items-baseline justify-between gap-2" data-testid="durchlaufgeld-summe">
              <span>{t("halle.uebersicht.summe")}</span>
              <strong className="tabular-nums">{formatEuro(auszahlungen.totalNetCents, locale)}</strong>
            </p>
            <ul className="space-y-3">
              {auszahlungen.rows.map((a) => (
                <li key={a.matchId ?? a.tournamentId} className="card space-y-2" data-testid="halle-durchlauf">
                  <h3 className="font-semibold break-words">{a.teams ? t("halle.uebersicht.vs", { home: a.teams[0], away: a.teams[1] }) : a.title}</h3>
                  <p className="text-sm text-muted">
                    <time dateTime={a.startsAt.toISOString()}>{uhr(a.startsAt)}</time>
                    {mehrere ? ` · ${a.venueName}` : ""}
                  </p>
                  <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm tabular-nums">
                    <dt>{t("halle.uebersicht.eingezogen")}</dt>
                    <dd className="text-right">{formatEuro(a.creditedCents, locale)}</dd>
                    <dt>{t("halle.uebersicht.abgezogen")}</dt>
                    <dd className="text-right">{formatEuro(a.deductedCents, locale)}</dd>
                    <dt className="font-semibold">{t("halle.uebersicht.vorgemerkt")}</dt>
                    <dd className="text-right font-semibold">{formatEuro(a.netCents, locale)}</dd>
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
