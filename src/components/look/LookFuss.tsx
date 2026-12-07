import Link from "next/link";
import { gesperrtFuerNutzer, pfadGesperrt } from "@/lib/turnier-only";
import { getT } from "@/server/locale";
import { SUCHE_ASSISTENT_PFAD, sucheEinstieg } from "@/lib/suche-einstieg";
import { sucheAssistentAn } from "@/server/suche-assistent";
import { getCurrentUser } from "@/server/session";
import { isVenueManager } from "@/server/venue-access-rules";

/**
 * Fußzeile der Look-Seiten: dieselben Links und Regeln wie `Footer` (Turnier-Betrieb ohne gesperrte Bereiche, „Für Hallenbetreiber“ je nach Hallenzugang), aber in Gruppen:
 * Entdecken, Hilfe, Rechtliches (der Sprachumschalter steht nur auf /hilfe, dort sind beide Sprachen vollständig). Solange sie auf einer Look-Seite steht, blendet look.css die bisherige Fußzeile aus (nur dann); die Links bleiben also genau einmal da.
 */
export async function LookFuss({ kompakt = false }: { kompakt?: boolean } = {}) {
  const { t } = await getT();
  const user = await getCurrentUser();
  const nurTurnier = gesperrtFuerNutzer(user);
  const show = (href: string) => !nurTurnier || !pfadGesperrt(href);
  const hallenHref = user && (await isVenueManager(user.id)) ? "/halle" : "/halle/anfragen";
  const assistentAn = await sucheAssistentAn();
  const einstieg = sucheEinstieg(assistentAn, Boolean(user));
  const gruppen: { id: string; titel: string; label: string; links: [string, string][] }[] = [
    {
      id: "entdecken",
      titel: t("footer.discover"),
      label: t("footer.discover"),
      links: [
        ["/spiele", t("nav.live")],
        ["/rangliste", t("nav.ranking")],
        ["/teams", t("footer.teams")],
        ["/spieler", t("footer.players")],
        ["/hallen", t("footer.venues")],
        ["/mitspieler", t("footer.freePlayers")],
        [einstieg.href, assistentAn ? einstieg.label : t("footer.matchmaking")], // Spiel suchen (Schalter AN) bzw. Spiel anbieten wie bisher
      ],
    },
    {
      id: "hilfe",
      titel: t("footer.help"),
      label: t("footer.helpContact"),
      links: [
        ["/hilfe", t("footer.help")],
        ["/kontakt", t("footer.contact")],
        [hallenHref, t("footer.operators")],
      ],
    },
    {
      id: "rechtliches",
      titel: t("footer.legal"),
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
        {gruppen.filter((g) => !kompakt || g.id === "rechtliches").map((g) => {
          const links = g.links.filter(([href]) => show(href.startsWith("/anmelden?next=") ? SUCHE_ASSISTENT_PFAD : href)); // Gäste: der Anmeldeumweg gilt wie der Pfad dahinter
          if (links.length === 0) return null;
          return (
            <nav key={g.id} aria-label={g.label} className="lk-fuss-gruppe">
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
      </div>
    </div>
  );
}
