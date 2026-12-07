import Link from "next/link";
import { translator, type Locale, type Translator } from "@/lib/i18n";
import { staerkeLabel } from "@/lib/staerke-text";
import { stadtLabel } from "@/lib/stadt-text";
import { formatDateTime, formatTime } from "@/lib/time";
import type { OpenSearch } from "@/server/matchmaking";
import { AcceptSearch } from "./AcceptSearch";

function wanted(t: Translator, min: number | null, max: number | null): string {
  if (min === null && max === null) return t("page.matchmaking.form.any");
  const lo = min ?? 1;
  const hi = max ?? 5;
  return lo === hi ? t("page.matchmaking.searches.wantOne", { n: lo, label: staerkeLabel(t, lo) }) : t("page.matchmaking.searches.wantRange", { lo, hi, a: staerkeLabel(t, lo), b: staerkeLabel(t, hi) });
}

/**
 * Offene Spiele mit allen Angaben, die ein anderes Team für die Entscheidung braucht.
 * `mine` sind die Teams der angemeldeten Person (als Admin), mit denen sie annehmen kann.
 */
export function OpenSearches({ searches, mine, myWaitingTeamIds, loggedIn = true, locale = "de" }: { searches: OpenSearch[]; mine: { id: string; name: string; elo: number; strength: number }[]; myWaitingTeamIds: string[]; loggedIn?: boolean; locale?: Locale }) {
  const t = translator(locale);
  const dt = (d: Date) => formatDateTime(d, locale);
  if (searches.length === 0) {
    return (
      <p className="card text-sm text-muted" data-testid="open-searches-empty">
        {t("page.matchmaking.searches.empty")}
      </p>
    );
  }
  return (
    <ul className="space-y-3" data-testid="open-searches">
      {searches.map((s) => {
        const own = myWaitingTeamIds.includes(s.teamId);
        const candidates = mine.filter((t) => t.id !== s.teamId);
        return (
          <li key={s.id} className="card space-y-3" data-testid="open-search">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <Link href={`/teams/${s.teamSlug}`} className="inline-flex min-h-11 items-center text-lg font-semibold hover:text-accent-fg">
                  {s.teamName}
                </Link>
                {s.verified && <span className="ml-2 rounded bg-accent-soft px-1.5 py-0.5 text-xs text-accent-fg">{t("page.matchmaking.searches.verified")}</span>}
                {own && <span className="ml-2 rounded bg-white/10 px-1.5 py-0.5 text-xs text-muted">{t("page.matchmaking.searches.own")}</span>}
                <p className="text-sm text-muted">
                  {t("page.matchmaking.searches.minutes", { city: stadtLabel(t, s.city), n: s.durationMin })}
                </p>
              </div>
              <div className="text-right text-sm">
                <p className="font-heading text-xl font-bold tabular-nums">Elo {s.elo}</p>
                <p className="text-xs text-muted">{s.playedMatches === 0 ? t("page.matchmaking.searches.eloGuess") : t(s.playedMatches === 1 ? "page.matchmaking.searches.eloPlayedOne" : "page.matchmaking.searches.eloPlayed", { n: s.playedMatches })}</p>
              </div>
            </div>

            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-3">
              <div>
                <dt className="text-xs text-muted">{t("page.matchmaking.searches.strength")}</dt>
                <dd>{t("page.matchmaking.searches.strengthValue", { n: s.strength, label: staerkeLabel(t, s.strength) })}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">{t("page.matchmaking.searches.players")}</dt>
                <dd>{t(s.members === 1 ? "page.matchmaking.searches.playersValueOne" : "page.matchmaking.searches.playersValue", { n: s.members })}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">{t("page.matchmaking.searches.want")}</dt>
                <dd>{wanted(t, s.wantStrengthMin, s.wantStrengthMax)}</dd>
              </div>
              <div className="col-span-2 sm:col-span-3">
                <dt className="text-xs text-muted">{t("page.matchmaking.searches.windows")}</dt>
                <dd>
                  <ul className="space-y-0.5">
                    {s.windows.map((w) => (
                      <li key={w.from}>
                        {t("page.matchmaking.window", { from: dt(new Date(w.from)), to: formatTime(new Date(w.to), locale) })}
                      </li>
                    ))}
                  </ul>
                </dd>
              </div>
              {s.note && (
                <div className="col-span-2 sm:col-span-3">
                  <dt className="text-xs text-muted">{t("page.matchmaking.searches.note")}</dt>
                  <dd className="whitespace-pre-line">{s.note}</dd>
                </div>
              )}
            </dl>

            <p className="text-xs text-muted">
              {t("page.matchmaking.searches.since", { a: dt(s.createdAt), b: dt(s.expiresAt) })}
            </p>

            {!loggedIn && (
              <Link href={`/anmelden?next=${encodeURIComponent("/suche#offen")}`} className="btn btn-primary w-full sm:w-auto">
                {t("page.matchmaking.searches.signInAccept")}
              </Link>
            )}
            {loggedIn && !own && candidates.length === 0 && (
              <p className="border-t border-line pt-3 text-xs text-muted">{t("page.matchmaking.searches.needTeam")}</p>
            )}
            {!own && candidates.length > 0 && (
              <AcceptSearch entryId={s.id} teams={candidates} opponent={{ name: s.teamName, elo: s.elo, wantMin: s.wantStrengthMin, wantMax: s.wantStrengthMax }} locale={locale} />
            )}
          </li>
        );
      })}
    </ul>
  );
}
