import Link from "next/link";
import { translator, type Locale } from "@/lib/i18n";

/** Angemeldet, aber ohne anmeldbares Team: zwei Wege. Spieler brauchen den Teamlink ihres Captains (kein Knopf), Captains gründen ein Team und kommen hierher zurück. */
export function NoTeamHint({ locale, href }: { locale: Locale; href: string }) {
  const t = translator(locale);
  return (
    <section className="card space-y-3" data-testid="no-team-hint" lang={locale}>
      <h2 className="font-semibold">{t("turnier.noTeam.lead")}</h2>
      <div className="space-y-1" data-testid="no-team-player">
        <h3 className="text-sm font-semibold">{t("turnier.noTeam.playerTitle")}</h3>
        <p className="text-sm text-muted">{t("turnier.noTeam.playerText")}</p>
      </div>
      <div className="space-y-2 border-t border-line pt-3" data-testid="no-team-captain">
        <h3 className="text-sm font-semibold">{t("turnier.noTeam.captainTitle")}</h3>
        <p className="text-sm text-muted">{t("turnier.noTeam.captainText")}</p>
        <Link href={href} className="btn btn-primary w-full">{t("turnier.noTeam.create")}</Link>
      </div>
    </section>
  );
}
