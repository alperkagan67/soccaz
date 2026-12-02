import Link from "next/link";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { formatEuro } from "@/lib/money";
import { getT } from "@/server/locale";
import { priceFor } from "@/server/pricing";
import { zahlungenAus } from "@/server/zahlungen-aus";

const STEPS = ["s1", "s2", "s3", "s4"] as const;
const TURNIER_STEPS = ["t1", "t2", "t3", "t4"] as const; // TURNIER_ONLY: Weg zum Turnier statt Lobby, Hallen-Veto und Rangliste

/** Die Plattform in vier Schritten im Look (Daten und Texte wie in HowItWorks: Preis aus den echten Preisregeln, Zahlungen AUS ohne Zahlungsaussage, Turnier-Betrieb ohne Zähler der ganzen Plattform). */
export async function LookSchritte({ nurTurnier = false }: { nurTurnier?: boolean }) {
  const { t } = await getT();
  const aus = await zahlungenAus();
  const price = nurTurnier ? null : await priceFor(db, null, 60);
  const counts = nurTurnier ? null : ((await db.execute(sql`select (select count(*)::int from teams where archived_at is null) as teams, (select count(*)::int from users where onboarded_at is not null and banned_at is null) as players, (select count(*)::int from matches where status = 'played') as games`)).rows as { teams: number; players: number; games: number }[])[0];
  return (
    <section className="space-y-4" aria-labelledby="how-h" data-testid="how-it-works">
      <div className="lk-abschnitt-kopf">
        <h2 id="how-h" className="lk-abschnitt">{t("how.title")}</h2>
        <p className="lk-text">{t(nurTurnier ? "how.t.lead" : aus ? "how.leadAus" : "how.lead")}</p>
      </div>
      {counts && (
        <ul className="lk-zahlen" aria-label="Socaz in Zahlen" data-testid="platform-stats">
          {[
            [counts.teams, "Teams"],
            [counts.players, "Spieler"],
            [counts.games, "Spiele"],
          ].map(([n, label]) => (
            <li key={label} className="lk-karte">
              <span className="lk-zahlen-wert">{n}</span>
              <span className="lk-text">{label}</span>
            </li>
          ))}
        </ul>
      )}
      <ol className="lk-raster lk-raster-2 lk-liste">
        {(nurTurnier ? TURNIER_STEPS : STEPS).map((s, i) => (
          <li key={s} className="lk-karte lk-schritt">
            <span className="lk-zahl" aria-hidden>{i + 1}</span>
            <span>
              <span className="lk-titel lk-block">{t(`how.${s}.title` as const)}</span>
              <span className="lk-text lk-block">{t(`how.${s}.text` as const)}</span>
            </span>
          </li>
        ))}
      </ol>
      <div className="lk-karte space-y-1">
        <h3 className="lk-titel">{t(aus ? "how.fee.title" : "how.price.title")}</h3>
        <p className="lk-text">{aus ? t("how.fee.text") : nurTurnier ? t("how.t.price.text") : t("how.price.text", { price60: price ? formatEuro(price.priceCents) : "–" })}</p>
        <Link href="/hilfe" className="lk-text lk-link">{t("how.more")}</Link>
      </div>
    </section>
  );
}
