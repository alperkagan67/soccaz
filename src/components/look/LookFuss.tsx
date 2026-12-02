import Link from "next/link";
import { LanguageSwitch } from "@/components/LanguageSwitch";
import { gesperrtFuerNutzer, pfadGesperrt } from "@/lib/turnier-only";
import { getT } from "@/server/locale";
import { getCurrentUser } from "@/server/session";
import { isVenueManager } from "@/server/venue-access-rules";

/**
 * Fußzeile der Look-Seiten: dieselben Links und Regeln wie `Footer` (Turnier-Betrieb ohne gesperrte Bereiche, „Für Hallenbetreiber“ je nach Hallenzugang), aber in Gruppen:
 * Entdecken, Hilfe, Rechtliches, Sprache. Solange sie auf einer Look-Seite steht, blendet look.css die bisherige Fußzeile aus (nur dann); die Links bleiben also genau einmal da.
 */
export async function LookFuss({ kompakt = false }: { kompakt?: boolean } = {}) {
  const { locale, t } = await getT();
  const user = await getCurrentUser();
  const nurTurnier = gesperrtFuerNutzer(user);
  const show = (href: string) => !nurTurnier || !pfadGesperrt(href);
  const hallenHref = user && (await isVenueManager(user.id)) ? "/halle" : "/halle/anfragen";
  const gruppen: { titel: string; label: string; links: [string, string][] }[] = [
    {
      titel: "Entdecken",
      label: "Entdecken",
      links: [
        ["/spiele", t("nav.live")],
        ["/rangliste", t("nav.ranking")],
        ["/teams", t("footer.teams")],
        ["/spieler", t("footer.players")],
        ["/hallen", t("footer.venues")],
        ["/mitspieler", t("footer.freePlayers")],
        ["/matchmaking", t("footer.matchmaking")],
      ],
    },
    {
      titel: "Hilfe",
      label: "Hilfe und Kontakt",
      links: [
        ["/hilfe", t("footer.help")],
        ["/kontakt", t("footer.contact")],
        [hallenHref, "Für Hallenbetreiber"],
      ],
    },
    {
      titel: "Rechtliches",
      label: t("footer.legal"),
      links: [
        ["/impressum", t("footer.imprint")],
        ["/datenschutz", t("footer.privacy")],
        ["/agb", t("footer.terms")],
        ["/hausordnung", t("footer.rules")],
      ],
    },
  ];
  return (
    <div className={kompakt ? "lk-fuss lk-fuss-kompakt" : "lk-fuss"} data-look-fuss data-testid="look-fuss">
      <div className="lk-fuss-gruppen">
        {gruppen.filter((g) => !kompakt || g.titel === "Rechtliches").map((g) => {
          const links = g.links.filter(([href]) => show(href));
          if (links.length === 0) return null;
          return (
            <nav key={g.titel} aria-label={g.label} className="lk-fuss-gruppe">
              <p className="lk-fuss-titel" aria-hidden>{g.titel}</p>
              <ul className="lk-liste">
                {links.map(([href, text]) => (
                  <li key={href}>
                    <Link href={href} className="lk-fuss-link">{text}</Link>
                  </li>
                ))}
              </ul>
            </nav>
          );
        })}
        <div className="lk-fuss-gruppe">
          <p className="lk-fuss-titel" aria-hidden>Sprache</p>
          <div className="lk-fuss-sprache">
            <LanguageSwitch current={locale} label={t("footer.language")} />
          </div>
        </div>
      </div>
    </div>
  );
}
