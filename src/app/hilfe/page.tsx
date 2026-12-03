import type { Metadata } from "next";
import { connection } from "next/server";
import { db } from "@/db";
import { formatEuro, shareFor } from "@/lib/money";
import { hilfeTexte } from "@/lib/hilfe-texte";
import { LanguageSwitch } from "@/components/LanguageSwitch";
import { getLocale, getT } from "@/server/locale";
import { priceFor } from "@/server/pricing";
import { zahlungenAus } from "@/server/zahlungen-aus";
import { appleLoginAktiv } from "@/lib/legal";
import { Auszeichnung } from "./Auszeichnung";
import { Q } from "./Q";

// Die Texte stehen in src/lib/hilfe-texte.ts (Deutsch und Englisch, eine Quelle je Sprache, Paritätstest). Diese Seite setzt sie nur zusammen:
// Gruppen je nach Modus (Zahlungen AN/AUS), Beträge als Platzhalter, Fragen mit Bereich (TURNIER_ONLY blendet Fragen zu gesperrten Bereichen aus, src/lib/hilfe-sichtbar.ts).
export async function generateMetadata(): Promise<Metadata> {
  return { title: hilfeTexte(await getLocale()).titel };
}

export default async function HelpPage() {
  await connection();
  const { locale, t } = await getT();
  const h = hilfeTexte(locale);
  const aus = await zahlungenAus(); // Modus Zahlungen AUS (Go-live): kein Abschnitt zu Preis und Zahlung, nur der Hinweissatz
  const [p60, p90] = await Promise.all([priceFor(db, null, 60), priceFor(db, null, 90)]);
  const e = (c: number | undefined) => (c === undefined ? "–" : formatEuro(c));
  const werte = { p60: e(p60?.priceCents), p90: e(p90?.priceCents), anteil12: p60 ? e(shareFor(p60.priceCents, 12)) : "–", hinweis: h.hinweis, gast: h.gastSicht, anmeldeweg: appleLoginAktiv() ? h.anmeldeweg.mitApple : h.anmeldeweg.ohneApple };

  return (
    <div data-lesetext className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-3xl font-bold">{h.titel}</h1>
        <p className="text-muted">
          <Auszeichnung text={h.einleitung} />
        </p>
        {/* Der Sprachumschalter steht NUR hier: die Hilfe ist die Seite, die in beiden Sprachen vollständig ist (Entscheid t2q). Der Sprach-Cookie gilt weiter überall. */}
        <LanguageSwitch current={locale} label={t("footer.language")} />
      </header>

      {h.gruppen
        .filter((g) => !g.nur || (g.nur === "aus") === aus)
        .map((g) => (
          <section key={g.id} className="space-y-2" id={g.anker}>
            <h2 className="text-lg font-semibold">{g.titel}</h2>
            {g.fragen.map((f) => (
              <Q key={f.id} q={f.q} bereich={f.bereich}>
                {(f.absaetze ?? []).map((a, i) => (
                  <p key={i} className={a.klein ? "text-xs" : undefined}>
                    <Auszeichnung text={typeof a.text === "string" ? a.text : aus ? a.text.aus : a.text.an} werte={werte} />
                  </p>
                ))}
                {f.liste &&
                  (f.geordnet ? (
                    <ol className="list-decimal space-y-1 pl-5">
                      {f.liste.map((t, i) => (
                        <li key={i}>
                          <Auszeichnung text={t} werte={werte} />
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <ul className="list-disc space-y-1 pl-5">
                      {f.liste.map((t, i) => (
                        <li key={i}>
                          <Auszeichnung text={t} werte={werte} />
                        </li>
                      ))}
                    </ul>
                  ))}
              </Q>
            ))}
          </section>
        ))}
    </div>
  );
}
