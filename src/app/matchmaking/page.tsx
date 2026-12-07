import type { Metadata } from "next";
import Link from "next/link";
import { ActionButton } from "@/components/ActionButton";
import { formatDateTime, formatTime } from "@/lib/time";
import { RichText } from "@/components/RichText";
import { getT } from "@/server/locale";
import { leaveQueueAction } from "@/server/matchmaking-actions";
import { stadtLabel } from "@/lib/stadt-text";
import { CITIES } from "@/lib/validation";
import { OpenSearches } from "@/components/OpenSearches";
import { listOpenSearches, queueOverview, teamElo } from "@/server/matchmaking";
import { myAdminTeams } from "@/server/requests";
import { getCurrentUser } from "@/server/session";
import { redirect } from "next/navigation";
import { matchmakingZiel } from "@/lib/suche-einstieg";
import { sucheAssistentAn } from "@/server/suche-assistent";
import { QueueForm } from "./QueueForm";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("page.matchmaking.title") };
}

export default async function MatchmakingPage({ searchParams }: PageProps<"/matchmaking">) {
  const { locale, t } = await getT();
  const sp = await searchParams;
  // Backlog 422 Schritt 2: Ist der Assistent AN (Schalter suche_assistent_enabled), führt diese Seite dorthin bzw. auf die Liste (vorläufig 307, nicht 308: der Schalter kann zurückgenommen werden;
  // dauerhaft 308 erst mit dem Entfernen der Seite in Schritt 3). AUS: die Seite bleibt wie heute.
  if (await sucheAssistentAn()) redirect(matchmakingZiel(sp, CITIES));
  const city = typeof sp.city === "string" && (CITIES as readonly string[]).includes(sp.city) ? sp.city : undefined;
  const durationMin = sp.dauer === "60" ? 60 : sp.dauer === "90" ? 90 : undefined;
  const user = await getCurrentUser();
  const [{ waiting, mine, minDay }, adminTeams] = await Promise.all([queueOverview(user?.id ?? null), user?.onboardedAt ? myAdminTeams(user.id) : Promise.resolve([])]);
  const waitingIds = new Set(mine.filter((m) => m.status === "waiting").map((m) => m.teamId));
  const free = adminTeams.filter((t) => !waitingIds.has(t.id));
  const searches = await listOpenSearches({ city, durationMin });
  const mineForAccept = await Promise.all(adminTeams.map(async (t) => ({ id: t.id, name: t.name, elo: await teamElo(t.id), strength: t.strength })));

  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <h1 className="text-3xl font-bold">{t("page.matchmaking.title")}</h1>
        <p className="text-muted">{t("page.matchmaking.lead")}</p>
      </header>

      <ol className="card space-y-1 text-sm text-muted">
        <li><strong className="text-ink">1.</strong> {t("page.matchmaking.step1")}</li>
        <li><strong className="text-ink">2.</strong> {t("page.matchmaking.step2")}</li>
        <li><strong className="text-ink">3.</strong> <RichText text={t("page.matchmaking.step3")} /></li>
        <li><strong className="text-ink">4.</strong> <RichText text={t("page.matchmaking.step4")} /></li>
      </ol>

      {waiting.length > 0 && (
        <p className="text-sm text-muted" data-testid="waiting">
          {t("page.matchmaking.waiting", { list: waiting.map((w) => `${stadtLabel(t, w.city)} ${w.n} ${w.n === 1 ? t("page.matchmaking.waitingTeam") : t("page.matchmaking.waitingTeams")}`).join(", ") })}
        </p>
      )}

      <section className="space-y-3" aria-labelledby="open-h" id="offen">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h2 id="open-h" className="text-xl font-bold">{t("page.matchmaking.open", { n: searches.length })}</h2>
          <form className="flex min-w-0 max-w-full flex-wrap gap-2" role="search" aria-label={t("page.matchmaking.filterLabel")}>
            <select name="city" defaultValue={city ?? ""} aria-label={t("page.matchmaking.city")} className="field !w-auto min-w-[9rem] flex-1 text-sm">
              <option value="">{t("page.matchmaking.allCities")}</option>
              {CITIES.map((c) => (
                <option key={c} value={c}>{stadtLabel(t, c)}</option>
              ))}
            </select>
            <select name="dauer" defaultValue={durationMin ? String(durationMin) : ""} aria-label={t("page.matchmaking.duration")} className="field !w-auto min-w-[9rem] flex-1 text-sm">
              <option value="">{t("page.matchmaking.allDurations")}</option>
              <option value="60">{t("page.matchmaking.min", { n: 60 })}</option>
              <option value="90">{t("page.matchmaking.min", { n: 90 })}</option>
            </select>
            <button className="btn btn-ghost whitespace-nowrap !px-4 text-sm">{t("page.matchmaking.filter")}</button>
          </form>
        </div>
        <p className="text-sm text-muted">{t("page.matchmaking.openLead")}</p>
        <OpenSearches searches={searches} mine={mineForAccept} myWaitingTeamIds={[...waitingIds]} locale={locale} />
      </section>

      {mine.map((m) => (
        <section key={m.id} className="card space-y-2" data-testid="my-queue">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold">{m.teamName}</span>
            {m.status === "waiting" ? <span className="text-sm text-ink">{t("page.matchmaking.mineOpen")}</span> : <span className="text-sm text-accent-fg">{t("page.matchmaking.mineFound")}</span>}
          </div>
          <p className="text-sm text-muted">
            {t("page.matchmaking.mineSince", { city: stadtLabel(t, m.city), min: m.durationMin, when: formatDateTime(m.createdAt, locale) })}
          </p>
          <ul className="text-xs text-muted">
            {m.windows.map((w) => (
              <li key={w.from}>
                {t("page.matchmaking.window", { from: formatDateTime(new Date(w.from), locale), to: formatTime(new Date(w.to), locale) })}
              </li>
            ))}
          </ul>
          {m.status === "waiting" ? (
            <ActionButton action={leaveQueueAction.bind(null, m.teamId)} label={t("page.matchmaking.cancel")} pendingText={t("page.matchmaking.accept.wait")} />
          ) : (
            m.matchId && <Link href={`/lobby/${m.matchId}`} className="btn btn-primary">{t("page.matchmaking.toLobby")}</Link>
          )}
        </section>
      ))}

      {!user ? (
        <Link href="/anmelden?next=/matchmaking" className="btn btn-primary w-full">{t("page.matchmaking.signIn")}</Link>
      ) : adminTeams.length === 0 ? (
        <p className="card text-sm text-muted">{t("page.matchmaking.captainsOnly")} <Link href="/app/teams/neu" className="text-accent-fg underline">{t("page.matchmaking.createTeam")}</Link></p>
      ) : free.length > 0 ? (
        <QueueForm teams={free.map((tm) => ({ id: tm.id, name: tm.name, city: tm.city }))} minDay={minDay} locale={locale} />
      ) : null}
    </div>
  );
}
