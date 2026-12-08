// Admin-Anzeige "Zahlstand ungeklärt" (Liste auf der Finanzseite und Hinweis auf der Spielseite). Nur Anzeige; die Daten kommen aus state-unknown-admin.ts.
import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { formatDateTime } from "@/lib/time";
import { ABGLEICH_TEXT, istGeklaert, zahlstandHinweis } from "@/lib/zahlstand";
import { recheckZahlstandAction } from "@/server/admin-finance-actions";
import type { ZahlstandEintrag } from "@/server/payments/state-unknown-admin";

const stehenLassen = (entity: ZahlstandEintrag["entity"]) => `Stehen lassen heißt: nichts tun – ${entity === "match" ? "das Spiel" : "das Turnier"} läuft weiter.`;

const entscheidSatz = (entity: ZahlstandEintrag["entity"]) => {
  const sache = entity === "match" ? "das Spiel" : "das Turnier";
  return `Öffne ${sache} und entscheide dort: absagen und Gezahltes erstatten, oder ${sache} stehen lassen. ${stehenLassen(entity)}`;
};

function Eintrag({ e, jetzt, geklaert }: { e: ZahlstandEintrag; jetzt: Date; geklaert: boolean }) {
  return (
    <li className="space-y-2">
      <Link href={`/admin/finanzen/${e.entity === "match" ? "spiel" : "turnier"}/${e.id}`} className="inline-flex min-h-11 items-center font-semibold underline">{e.entity === "tournament" ? "Turnier " : ""}{e.titel}{e.startsAt ? `, ${formatDateTime(e.startsAt)} Uhr` : ""}</Link>
      <p className="text-sm text-muted">Gemeldet am {formatDateTime(e.seit)}{e.fensterEnde ? `, Nachzahlfrist bis ${formatDateTime(e.fensterEnde)}` : ""}.</p>
      <p className="text-sm">{geklaert ? `Nicht bezahlt. ${entscheidSatz(e.entity)}` : zahlstandHinweis(e.startsAt, jetzt, e.abgleich?.ergebnis, e.entity)}</p>
      {e.abgleich && <p className="text-sm" data-testid="zahlstand-abgleich">Abgefragt am {formatDateTime(e.abgleich.at)}: {ABGLEICH_TEXT[e.abgleich.ergebnis]}</p>}
      <div className="space-y-1 sm:max-w-xs">
        <ActionForm action={recheckZahlstandAction.bind(null, e.entity, e.id)} submit="Zahlstand erneut abfragen" className="space-y-2" quiet />
        <p className="text-xs text-muted">Fragt nur beim Zahlungsdienst nach und bricht nichts ab.</p>
      </div>
    </li>
  );
}

export function ZahlstandListe({ eintraege, jetzt }: { eintraege: ZahlstandEintrag[]; jetzt: Date }) {
  if (eintraege.length === 0) return null;
  const geklaert = eintraege.filter((e) => istGeklaert(e.startsAt, jetzt, e.abgleich?.ergebnis));
  const ungeklaert = eintraege.filter((e) => !geklaert.includes(e));
  return (
    <section id="zahlstand-ungeklaert" className="card space-y-4" aria-label="Zahlstand" data-testid="zahlstand-ungeklaert">
      {ungeklaert.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-lg font-semibold">Zahlstand ungeklärt</h2>
          <ul className="space-y-4">{ungeklaert.map((e) => <Eintrag key={e.id} e={e} jetzt={jetzt} geklaert={false} />)}</ul>
        </div>
      )}
      {geklaert.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-lg font-semibold">Stand geklärt – Entscheidung nötig</h2>
          <ul className="space-y-4">{geklaert.map((e) => <Eintrag key={e.id} e={e} jetzt={jetzt} geklaert />)}</ul>
        </div>
      )}
    </section>
  );
}

/** Hinweis auf der Finanzseite des Spiels bzw. Turniers. Beim Spiel steht der Absage-Knopf unten auf derselben Seite (`absagbar`), beim Turnier auf der Turnierseite. */
export function ZahlstandSpielHinweis({ eintrag, jetzt, absagbar = true }: { eintrag: ZahlstandEintrag | undefined; jetzt: Date; absagbar?: boolean }) {
  if (!eintrag) return null;
  const geklaert = istGeklaert(eintrag.startsAt, jetzt, eintrag.abgleich?.ergebnis);
  const turnier = eintrag.entity === "tournament";
  const entscheiden = turnier ? entscheidSatz("tournament") : absagbar ? `Entscheide unten: „Spiel absagen und erstatten“, oder das Spiel stehen lassen. ${stehenLassen("match")}` : "Das Spiel lässt sich nicht mehr absagen.";
  return (
    <p className="card text-sm" role="status" data-testid="zahlstand-hinweis">
      <strong className="block">{geklaert ? "Zahlstand geklärt: nicht bezahlt – Entscheidung nötig" : "Zahlstand ungeklärt"}</strong>
      {geklaert ? entscheiden : zahlstandHinweis(eintrag.startsAt, jetzt, undefined, eintrag.entity)}{" "}
      {turnier && <Link href={`/turniere/${eintrag.id}`} className="mr-4 inline-flex min-h-11 items-center font-semibold underline">{geklaert ? "Turnier öffnen – absagen oder stehen lassen" : "Turnier öffnen"}</Link>}
      <Link href="/admin/finanzen#zahlstand-ungeklaert" className="inline-flex min-h-11 items-center underline">Zur Liste</Link>
    </p>
  );
}
