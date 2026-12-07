import type { Metadata } from "next";
import Link from "next/link";
import { LookHuelle } from "@/components/look/LookHuelle";
import { formatEuro } from "@/lib/money";
import { isPlatformAdmin } from "@/lib/roles";
import { stadtLabel } from "@/lib/stadt-text";
import { CITIES } from "@/lib/validation";
import { getCurrentUser } from "@/server/session";
import { zahlungenAus } from "@/server/zahlungen-aus";
import { getT } from "@/server/locale";
import { isCaptainOfAnyTeam, listTournaments } from "@/server/tournaments";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("page.turniere.title") };
}

// 013 M3 PR 2: Turnierliste als einfache Zeilen in EINER Karte (AC-30 c), keine Hauptaktion in den Zeilen (AC-30 b), Größen 3xl, base, sm (AC-30 e).
// "Team anmelden" zeigt nur, wer Captain ist und wo die Anmeldung offen und nicht voll ist; angemeldet wird auf der Turnierseite, und `registerTeam` prüft Team-Admin und offene Anmeldung am SERVER (nicht diese Seite).
export default async function TournamentsPage({ searchParams }: PageProps<"/turniere">) {
  const { t: tr } = await getT();
  const sp = await searchParams;
  const city = typeof sp.city === "string" && (CITIES as readonly string[]).includes(sp.city) ? sp.city : undefined;
  const user = await getCurrentUser();
  const aus = await zahlungenAus(); // Modus Zahlungen AUS (Go-live): keine Preis- und Zahlungstexte
  const STATUS_BASIS = { registration: tr("page.turniere.status.registration"), payment: tr("page.turniere.status.payment"), running: tr("page.turniere.status.running"), finished: tr("page.turniere.status.finished"), cancelled: tr("page.turniere.status.cancelled") } as const;
  const STATUS = aus ? { ...STATUS_BASIS, payment: tr("page.turniere.status.paymentOff") } : STATUS_BASIS;
  const FORMAT = { round_robin: tr("page.turniere.format.round_robin"), knockout: tr("page.turniere.format.knockout"), groups_ko: tr("page.turniere.format.groups_ko") } as const;
  const [list, captain] = await Promise.all([listTournaments({ city, viewerId: user?.id ?? null }), user ? isCaptainOfAnyTeam(user.id) : Promise.resolve(false)]);
  // Turnier anlegen: nur Anzeige. Wer die Seite wirklich nutzen darf, entscheidet /app/turniere/neu am Server (isOrganizer oder Plattform-Admin); ein Nutzer ohne abgeschlossenes Willkommen geht über /willkommen?next=/app/turniere/neu und kommt danach zum Assistenten zurück.
  const mayHost = Boolean(user && (user.isOrganizer || isPlatformAdmin(user)));
  return (
    <LookHuelle>
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-3xl font-bold">{tr("page.turniere.title")}</h1>
        <p className="text-muted">{tr("page.turniere.lead")} {aus ? tr("page.turniere.leadOff") : tr("page.turniere.leadFee")}</p>
      </header>
      {mayHost && (
        <Link href="/app/turniere/neu" className="btn btn-primary w-full" data-testid="turnier-anlegen">
          {tr("page.turniere.create")}
        </Link>
      )}
      <form className="flex flex-wrap gap-2">
        <select name="city" defaultValue={city ?? ""} aria-label={tr("page.turniere.city")} className="field !w-auto min-w-[9rem] flex-1">
          <option value="">{tr("page.turniere.allCities")}</option>
          {CITIES.map((c) => (
            <option key={c} value={c}>{stadtLabel(tr, c)}</option>
          ))}
        </select>
        <button className="btn btn-ghost whitespace-nowrap">{tr("page.turniere.show")}</button>
      </form>
      {list.length === 0 ? (
        <p className="card text-muted">{tr("page.turniere.empty")}</p>
      ) : (
        <ul className="card divide-y divide-line" data-testid="tournament-list">
          {list.map((t) => {
            const open = t.status === "registration" && t.teams < t.maxTeams && !t.deadlinePassed;
            return (
              <li key={t.id} className="space-y-2 py-3 first:pt-0 last:pb-0" data-testid="tournament-row">
                <Link href={`/turniere/${t.id}`} className="block space-y-1 hover:text-accent-fg">
                  <span className="font-semibold">
                    {t.name}
                    {t.isPrivate && <span className="ml-2 rounded border border-line px-2 py-0.5 text-sm font-normal text-muted">{tr("page.turniere.private")}</span>}
                  </span>
                  <span className="block text-sm text-muted">
                    {stadtLabel(tr, t.city)} · {t.startsOn} · {FORMAT[t.format]}
                  </span>
                </Link>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm text-muted">
                    <span className="font-semibold text-ink">{aus && t.entryFeeCents === 0 ? STATUS[t.status] : STATUS_BASIS[t.status]}</span> · {tr("page.turniere.teams", { n: t.teams, max: t.maxTeams })}{aus && t.entryFeeCents === 0 ? "" : ` · ${t.entryFeeCents > 0 ? tr("page.turniere.perPlayer", { price: formatEuro(t.entryFeeCents) }) : tr("page.turniere.free")}`}
                  </p>
                  {open &&
                    (captain ? (
                      <Link href={`/turniere/${t.id}`} className="btn btn-ghost" data-testid="tournament-register">
                        {tr("page.turniere.register")}
                      </Link>
                    ) : (
                      <p className="text-sm text-muted" data-testid="tournament-captains-only">
                        {tr("page.turniere.captainsOnly")}
                      </p>
                    ))}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {!mayHost && (
        <p className="text-sm text-muted" data-testid="veranstalter-hinweis">
          {tr("page.turniere.host")}<br />
          <Link href="/kontakt" className="inline-flex min-h-11 items-center text-accent-fg underline">{tr("page.turniere.hostLink")}</Link>
        </p>
      )}
    </div>
    </LookHuelle>
  );
}
