import Link from "next/link";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { formatEuro } from "@/lib/money";
import { getT } from "@/server/locale";
import { priceFor } from "@/server/pricing";
import { zahlungenAus } from "@/server/zahlungen-aus";

const STEPS = ["s1", "s2", "s3", "s4"] as const;
const TURNIER_STEPS = ["t1", "t2", "t3", "t4"] as const; // TURNIER_ONLY: Weg zum Turnier statt Lobby, Hallen-Veto und Rangliste

/** Die Plattform in vier Schritten, so einfach wie möglich. Der Preis kommt aus den echten Preisregeln. */
export async function HowItWorks({ nurTurnier = false }: { nurTurnier?: boolean }) {
  const { t } = await getT();
  const aus = await zahlungenAus(); // Zahlungen AUS (Go-live): keine Preis- und Zahlungsaussage, nur der Hinweissatz
  const price = nurTurnier ? null : await priceFor(db, null, 60);
  // TURNIER_ONLY ohne Zähler: Teams, Spieler und Spiele der ganzen Plattform sagen nichts über die Turniere aus
  const counts = nurTurnier ? null : ((await db.execute(sql`select (select count(*)::int from teams where archived_at is null and kind = 'team') as teams, (select count(*)::int from users where onboarded_at is not null and banned_at is null) as players, (select count(*)::int from matches where status = 'played') as games`)).rows as { teams: number; players: number; games: number }[])[0];
  return (
    <section className="space-y-4" aria-labelledby="how-h" data-testid="how-it-works">
      <div className="space-y-1">
        <h2 id="how-h" className="text-lg font-semibold">{t("how.title")}</h2>
        <p className="text-muted">{t(nurTurnier ? "how.t.lead" : aus ? "how.leadAus" : "how.lead")}</p>
      </div>
      {counts && <ul className="grid grid-cols-3 gap-2 text-center" aria-label="Socaz in Zahlen" data-testid="platform-stats">
        {[
          [counts.teams, "Teams"],
          [counts.players, "Spieler"],
          [counts.games, "Spiele"],
        ].map(([n, label]) => (
          <li key={label} className="card !p-3">
            <span className="block font-heading text-lg font-bold tabular-nums">{n}</span>
            <span className="text-sm text-muted">{label}</span>
          </li>
        ))}
      </ul>}
      <ol className="grid gap-3 sm:grid-cols-2">
        {(nurTurnier ? TURNIER_STEPS : STEPS).map((s, i) => (
          <li key={s} className="card flex gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent font-heading text-lg font-extrabold text-accent-ink" aria-hidden>
              {i + 1}
            </span>
            <span>
              <span className="block font-semibold">{t(`how.${s}.title` as const)}</span>
              <span className="block text-sm text-muted">{t(`how.${s}.text` as const)}</span>
            </span>
          </li>
        ))}
      </ol>
      <div className="card space-y-1">
        <h3 className="font-semibold">{t(aus ? "how.fee.title" : "how.price.title")}</h3>
        <p className="text-sm text-muted">{aus ? t("how.fee.text") : nurTurnier ? t("how.t.price.text") : t("how.price.text", { price60: price ? formatEuro(price.priceCents) : "–" })}</p>
        <Link href="/hilfe" className="text-sm text-accent-fg underline">{t("how.more")}</Link>
      </div>
    </section>
  );
}
