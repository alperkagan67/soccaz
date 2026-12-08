import { formatDateTime, formatTime } from "@/lib/time";
import { getT } from "@/server/locale";
import { LinkButton } from "@/components/ui/LinkButton";
import { myCurrent } from "@/server/mygame";
import { colorByKey } from "@/lib/team-color";

/** Kleine Farbmarke vor dem Teamnamen; ohne Teamfarbe (Privatspiel) keine Marke. */
function Mark({ k }: { k: string | null }) {
  const c = colorByKey(k);
  return c ? <span aria-hidden="true" data-testid="game-color-mark" data-color={c.key} className="mr-1 inline-block size-3 rounded-full border border-line align-middle" style={{ backgroundColor: c.hex }} /> : null;
}

/** Ganz oben und auffällig: das eigene aktuelle Spiel und die eigenen offenen Lobbys, getrennt von der Liste aller offenen Lobbys. */
export async function MyGames({ userId, data }: { userId: string; data?: Awaited<ReturnType<typeof myCurrent>> }) {
  const { games, open } = data ?? (await myCurrent(userId)); // /app lädt die Daten selbst (auch für „Dein Stand“) und reicht sie weiter
  if (games.length === 0 && open.length === 0) return null;
  const { t, locale } = await getT();
  return (
    <section className="space-y-3 rounded-2xl border-2 border-accent bg-accent-soft p-4" aria-label={t("myGame.single")} data-testid="my-games">
      <h2 className="text-lg font-bold text-accent-fg">{games.length + open.length > 1 ? t("myGame.many") : t("myGame.single")}</h2>
      <ul className="space-y-2">
        {games.map((g) => (
          <li key={g.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-panel p-3" data-testid="my-game">
            <span>
              <span className="mr-2 rounded-md bg-accent px-2 py-0.5 font-heading text-sm font-extrabold text-accent-ink">#{g.number}</span>
              <span className="font-semibold"><Mark k={g.homeColor} />{g.home} {t("myGame.vs")} <Mark k={g.awayColor} />{g.away}</span>
              <span className="block text-sm text-muted">{g.timeOpen ? t("stand.timeOpen") : t("stand.detail.at", { when: formatDateTime(g.startsAt, locale) })}</span>
              <span className="block text-sm font-semibold text-ink">{t(g.phaseKey)}</span>
            </span>
            <LinkButton href={`/lobby/${g.id}`} size="sm">{t("stand.act.lobby")}</LinkButton>
          </li>
        ))}
        {open.map((o) => (
          <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-panel p-3" data-testid="my-open-lobby">
            <span>
              <span className="mr-2 rounded-md bg-accent px-2 py-0.5 font-heading text-sm font-extrabold text-accent-ink">#{o.number}</span>
              <span className="font-semibold">{o.team}</span>
              <span className="block text-sm text-muted">
                {o.windows.map((w) => t("myGame.window", { from: formatDateTime(new Date(w.from), locale), to: formatTime(new Date(w.to), locale) })).join(" · ")} · {t("myGame.minutes", { min: o.durationMin })}
              </span>
              <span className="block text-sm font-semibold text-ink">{t("app.lobbyOpenText")}</span>
            </span>
            <LinkButton href={`/lobby/offen/${o.id}`} size="sm">{t("stand.act.lobby")}</LinkButton>
          </li>
        ))}
      </ul>
    </section>
  );
}
