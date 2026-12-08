import Link from "next/link";
import { formatDateTime } from "@/lib/time";
import { getT } from "@/server/locale";
import type { ChallengeRow } from "@/server/requests";

/** Herausforderungen sind privat: Sie erscheinen nur beim herausgeforderten Team und beim Absender. Hier stehen sie an einem Ort. */
export async function Challenges({ incoming, outgoing }: { incoming: ChallengeRow[]; outgoing: ChallengeRow[] }) {
  if (incoming.length === 0 && outgoing.length === 0) return null;
  const { t, locale } = await getT();
  return (
    <section id="herausforderungen" className="space-y-3" aria-label={t("chal.label")} data-testid="challenges">
      {incoming.length > 0 && (
        <div className="space-y-2">
          <h2 className="text-lg font-semibold text-accent-fg">{t("chal.incoming", { n: incoming.length })}</h2>
          <ul className="space-y-2">
            {incoming.map((c) => (
              <li key={c.id} className="card flex flex-wrap items-center justify-between gap-2 border-accent/50" data-testid="challenge-incoming">
                <span>
                  <Link href={`/teams/${c.fromSlug}`} className="inline-flex min-h-11 items-center font-semibold hover:text-accent-fg">{c.fromTeam}</Link>{t("chal.mid")}<span className="font-semibold">{c.toTeam}</span>{t("chal.end")}
                  <span className="block text-sm text-muted">
                    {c.href ? t("chal.replyBy", { when: formatDateTime(c.startsAt, locale) }) : t("chal.meta", { when: formatDateTime(c.startsAt, locale), min: c.durationMin, city: c.city })}
                  </span>
                  {c.note && <span className="block text-xs text-muted">{c.note}</span>}
                </span>
                <Link href={c.href ?? `/suche/${c.id}`} className="btn btn-ghost text-sm">{t("chal.view")}</Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      {outgoing.length > 0 && (
        <div className="space-y-2">
          <h2 className="text-lg font-semibold">{t("chal.outgoing", { n: outgoing.length })}</h2>
          <ul className="space-y-2">
            {outgoing.map((c) => (
              <li key={c.id} className="card flex flex-wrap items-center justify-between gap-2" data-testid="challenge-outgoing">
                <span>
                  <span className="font-semibold">{c.fromTeam}</span>{t("chal.mid")}<Link href={`/teams/${c.toSlug}`} className="inline-flex min-h-11 items-center font-semibold hover:text-accent-fg">{c.toTeam}</Link>{t("chal.end")}
                  <span className="block text-sm text-muted">
                    {c.href ? t("chal.replyBy", { when: formatDateTime(c.startsAt, locale) }) : t("chal.metaShort", { when: formatDateTime(c.startsAt, locale), min: c.durationMin })} · {t("chal.waiting")}
                  </span>
                </span>
                <Link href={c.href ?? `/suche/${c.id}`} className="btn btn-ghost text-sm">{t("chal.open")}</Link>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted">{t("chal.privacy")}</p>
        </div>
      )}
    </section>
  );
}
