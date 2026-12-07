import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { alsSperrzeit, alsUhrzeit, WOCHENTAGE, STANDARD_BIS, STANDARD_VON } from "@/lib/halle-kalender";
import { getT } from "@/server/locale";
import { addClosureAction, removeClosureAction, saveOpeningHoursAction } from "@/server/venue-calendar-actions";
import { meineHallenKalender, venueCalendar } from "@/server/venue-calendar";
import { requireVenueManager } from "@/server/venue-session";
import { OeffnungszeitenForm, SperrzeitForm, type Tag } from "./KalenderForm";
import { RemoveClosure } from "./RemoveClosure";
import { lookAn } from "@/server/look-schalter";
import { KalenderAbschnitt, KalenderHalle, KalenderKopf } from "./KalenderLook";

export async function generateMetadata(): Promise<Metadata> {
  const { t: tr } = await getT();
  return { title: tr("halle.kal.titel"), robots: { index: false } };
}

/**
 * Für Hallenbetreiber: Öffnungszeiten je Wochentag und Sperrzeiten der eigenen Halle (Vertrag 011 AC-12). Zugang serverseitig (requireVenueManager, danach je Halle in der Datenbank).
 * Ohne eingetragene Öffnungszeiten gibt es keine wählbaren Zeiten ("Zeiten auf Anfrage").
 */
export default async function KalenderPage() {
  await connection(); // aktuelle Zeit: nur laufende und künftige Sperrzeiten
  const { t: tr, locale } = await getT();
  const user = await requireVenueManager("/halle/kalender");
  const hallen = await meineHallenKalender(user.id);
  const now = new Date();
  const imLook = await lookAn(); // Neuer Look (Paket L6, Schalter look_start_enabled, Standard AUS): nur der Rahmen ändert sich, Formulare und Texte sind dieselben Elemente
  const kalender = await Promise.all(hallen.map((h) => venueCalendar(user.id, h.id, now)));
  const liste = hallen.map((h, i) => {
    const k = kalender[i];
    const tage: Tag[] = WOCHENTAGE.map((_, idx) => {
      const z = k.hours.find((x) => x.weekday === idx + 1);
      return { weekday: idx + 1, offen: Boolean(z), von: z ? alsUhrzeit(z.opensMin) : STANDARD_VON, bis: z ? alsUhrzeit(z.closesMin) : STANDARD_BIS };
    });
    const oeffnungszeiten = (
      <>
      {h.aufAnfrage ? (
        <p className="text-sm font-semibold" data-testid="auf-anfrage">
          <span aria-hidden>■ </span>
          {tr("halle.kal.aufAnfrage")}
        </p>
      ) : (
        <p className="text-sm text-muted">{tr("halle.kal.nurIn")}</p>
      )}
      <p className="text-sm text-muted">{tr("halle.kal.ausserhalb")}</p>
      <OeffnungszeitenForm action={saveOpeningHoursAction.bind(null, h.id)} tage={tage} uid={h.id} locale={locale} />
      </>
    );
    const sperrzeiten = (
      <>
      <p className="text-sm text-muted">{tr("halle.kal.sperrHinweis")}</p>
      {k.closures.length === 0 ? (
        <p className="text-muted" data-testid="keine-sperren">
          {tr("halle.kal.keineSperren")}
        </p>
      ) : (
        <ul className="space-y-2" data-testid="sperren">
          {k.closures.map((c) => {
            const label = tr("halle.kal.sperrzeit", { von: alsSperrzeit(c.startsAt, locale), bis: alsSperrzeit(c.endsAt, locale) });
            return (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-line px-3 py-2">
                <span>{label}</span>
                <RemoveClosure action={removeClosureAction.bind(null, h.id, c.id)} label={label} locale={locale} />
              </li>
            );
          })}
        </ul>
      )}
      <SperrzeitForm action={addClosureAction.bind(null, h.id)} uid={h.id} locale={locale} />
      </>
    );
    if (imLook) {
      return (
        <KalenderHalle key={h.id} name={h.name} testId={`kalender-${h.id}`}>
          <KalenderAbschnitt titel={tr("halle.kal.oeffnung")}>{oeffnungszeiten}</KalenderAbschnitt>
          <KalenderAbschnitt titel={tr("halle.kal.sperrzeiten")}>{sperrzeiten}</KalenderAbschnitt>
        </KalenderHalle>
      );
    }
    return (
      <div key={h.id} className="space-y-4" data-testid={`kalender-${h.id}`}>
        <h2 className="text-xl font-bold">{h.name}</h2>
        <div className="card space-y-4">
          <h3 className="text-lg font-semibold">{tr("halle.kal.oeffnung")}</h3>
          {oeffnungszeiten}
        </div>
        <div className="card space-y-4">
          <h3 className="text-lg font-semibold">{tr("halle.kal.sperrzeiten")}</h3>
          {sperrzeiten}
        </div>
      </div>
    );
  });
  if (imLook) {
    return (
      <section className="mx-auto mt-4 max-w-2xl space-y-4">
        <KalenderKopf locale={locale} />
        {liste}
      </section>
    );
  }
  return (
    <section className="mx-auto mt-4 max-w-2xl space-y-6">
      <p>
        <Link href="/halle" className="underline inline-flex min-h-11 items-center">
          {tr("halle.kal.zurueck")}
        </Link>
      </p>
      <h1 className="text-2xl font-bold">{tr("halle.kal.titel")}</h1>
      {liste}
    </section>
  );
}
