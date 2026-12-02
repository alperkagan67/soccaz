import Link from "next/link";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { formatEuro } from "@/lib/money";
import { getT } from "@/server/locale";
import { priceFor } from "@/server/pricing";
import { zahlungenAus } from "@/server/zahlungen-aus";
import { ohneUmbruch } from "./text";

const STEPS = ["s1", "s2", "s3", "s4"] as const;
const TURNIER_STEPS = ["t1", "t2", "t3", "t4"] as const; // TURNIER_ONLY: Weg zum Turnier statt Lobby, Hallen-Veto und Rangliste
/** Zähler unter dieser Schwelle werden nicht gezeigt („0 Spiele“ wirbt nicht); die Leiste erscheint erst, wenn mindestens zwei Zähler darüber liegen. */
export const ZAHL_SCHWELLE = 10;

/** Die Plattform in vier Schritten im Look (Daten und Texte wie in HowItWorks: Preis aus den echten Preisregeln, Zahlungen AUS ohne Zahlungsaussage, Turnier-Betrieb ohne Zähler der ganzen Plattform). Die Zahlen stehen am Ende, nicht zwischen Überschrift und Schritten. */
export async function LookSchritte({ nurTurnier = false }: { nurTurnier?: boolean }) {
  const { t } = await getT();
  const aus = await zahlungenAus();
  const price = nurTurnier ? null : await priceFor(db, null, 60);
  const counts = nurTurnier ? null : ((await db.execute(sql`select (select count(*)::int from teams where archived_at is null and kind = 'team') as teams, (select count(*)::int from users where onboarded_at is not null and banned_at is null) as players, (select count(*)::int from matches where status = 'played') as games`)).rows as { teams: number; players: number; games: number }[])[0];
  const zahlen = counts
    ? ([
        [counts.teams, "Teams"],
        [counts.players, "Spieler"],
        [counts.games, "Spiele"],
      ] as [number, string][]).filter(([n]) => n >= ZAHL_SCHWELLE)
    : [];
  return (
    <section className="space-y-4" aria-labelledby="how-h" data-testid="how-it-works">
      <div className="lk-abschnitt-kopf">
        <h2 id="how-h" className="lk-abschnitt">{t("how.title")}</h2>
        <p className="lk-text">{ohneUmbruch(t(nurTurnier ? "how.t.lead" : aus ? "how.leadAus" : "how.lead"))}</p>
      </div>
      <ol className="lk-zeitleiste lk-liste">
        {(nurTurnier ? TURNIER_STEPS : STEPS).map((s, i) => (
          <li key={s} className="lk-etappe">
            <span className="lk-ziffer lk-anzeige" aria-hidden>{i + 1}</span>
            <span className="lk-etappe-text">
              <span className="lk-titel lk-block">{t(`how.${s}.title` as const)}</span>
              <span className="lk-text lk-block">{ohneUmbruch(t(`how.${s}.text` as const))}</span>
            </span>
          </li>
        ))}
      </ol>
      <div className="lk-gebuehr space-y-1">
        <h3 className="lk-titel">{t(aus ? "how.fee.title" : "how.price.title")}</h3>
        <p className="lk-text">{ohneUmbruch(aus ? t("how.fee.text") : nurTurnier ? t("how.t.price.text") : t("how.price.text", { price60: price ? formatEuro(price.priceCents) : "–" }))}</p>
        <Link href="/hilfe" className="lk-text lk-link">{t("how.more")}</Link>
      </div>
      {zahlen.length >= 2 && (
        <ul className="lk-zahlen" aria-label="Socaz in Zahlen" data-testid="platform-stats">
          {zahlen.map(([n, label]) => (
            <li key={label} className="lk-karte">
              <span className="lk-zahlen-wert">{n}</span>
              <span className="lk-text">{label}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
