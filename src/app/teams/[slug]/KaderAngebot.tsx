import Link from "next/link";
import { translator, type Locale } from "@/lib/i18n";
import { formatDateTime } from "@/lib/time";

/** Für Mitglieder, deren Team angemeldet ist und die noch in keinem Kader stehen. Der Link trägt bewusst NUR die Turnier-ID (kein Einladungstoken, kein Rücksprungziel). */
export function KaderAngebot({ locale, offers }: { locale: Locale; offers: { id: string; name: string; startsAt: Date | null }[] }) {
  const t = translator(locale);
  if (offers.length === 0) return null;
  return (
    <section className="card space-y-3" data-testid="kader-angebot" lang={locale}>
      <h2 className="font-semibold">{t("team.kader.title")}</h2>
      <ul className="space-y-3">
        {offers.map((o) => (
          <li key={o.id} className="space-y-2">
            <p className="text-sm">
              <span className="font-semibold">{o.name}</span>
              {o.startsAt && <span className="text-muted"> · {formatDateTime(o.startsAt)}{locale === "de" ? " Uhr" : ""}</span>}
            </p>
            <Link href={`/turniere/${o.id}`} className="btn btn-primary w-full">{t("team.kader.join")}</Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
