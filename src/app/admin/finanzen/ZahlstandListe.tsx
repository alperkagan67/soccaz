// Admin-Anzeige "Zahlstand ungeklärt" (Liste auf der Finanzseite und Hinweis auf der Spielseite). Nur Anzeige; die Daten kommen aus state-unknown-admin.ts.
import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { formatDateTime } from "@/lib/time";
import { ABGLEICH_TEXT, istGeklaert, zahlstandHinweis } from "@/lib/zahlstand";
import { recheckZahlstandAction } from "@/server/admin-finance-actions";
import type { ZahlstandEintrag } from "@/server/payments/state-unknown-admin";

function Eintrag({ e, jetzt, geklaert }: { e: ZahlstandEintrag; jetzt: Date; geklaert: boolean }) {
  return (
    <li className="space-y-2">
      <Link href={`/admin/finanzen/${e.entity === "match" ? "spiel" : "turnier"}/${e.id}`} className="inline-flex min-h-11 items-center font-semibold underline">{e.entity === "tournament" ? "Turnier " : ""}{e.titel}{e.startsAt ? `, ${formatDateTime(e.startsAt)} Uhr` : ""}</Link>
      <p className="text-sm text-muted">Gemeldet am {formatDateTime(e.seit)}{e.fensterEnde ? `, Nachzahlfrist bis ${formatDateTime(e.fensterEnde)}` : ""}.</p>
      <p className="text-sm">{geklaert ? `Nicht bezahlt. Öffne ${e.entity === "match" ? "das Spiel" : "das Turnier"} und entscheide dort: absagen und Gezahltes erstatten, oder ${e.entity === "match" ? "das Spiel" : "das Turnier"} stehen lassen.` : zahlstandHinweis(e.startsAt, jetzt, e.abgleich?.ergebnis)}</p>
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

export function ZahlstandSpielHinweis({ eintrag, jetzt }: { eintrag: ZahlstandEintrag | undefined; jetzt: Date }) {
  if (!eintrag) return null;
  const geklaert = istGeklaert(eintrag.startsAt, jetzt, eintrag.abgleich?.ergebnis);
  return (
    <p className="card text-sm" role="status" data-testid="zahlstand-hinweis">
      <strong className="block">{geklaert ? "Zahlstand geklärt: nicht bezahlt – Entscheidung nötig" : "Zahlstand ungeklärt"}</strong>
      {geklaert ? `Entscheide hier: absagen und Gezahltes erstatten, oder ${eintrag.entity === "match" ? "das Spiel" : "das Turnier"} stehen lassen.` : zahlstandHinweis(eintrag.startsAt, jetzt)}{" "}
      <Link href="/admin/finanzen#zahlstand-ungeklaert" className="inline-flex min-h-11 items-center underline">Zur Liste</Link>
    </p>
  );
}
