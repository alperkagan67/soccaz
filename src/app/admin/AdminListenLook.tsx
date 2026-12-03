import Link from "next/link";
import type { ReactNode } from "react";
import { LookStatus } from "@/components/look/LookBausteine";
import { formatDateTime } from "@/lib/time";
import { MehrMenue } from "./MehrMenue";

// L9 Teil 2 (Backlog 426/425): Zeilen für Nutzer, Moderation und Protokoll im neuen Look. Nur Darstellung: Daten, Texte, Aktionen und Rechte kommen unverändert von den Seiten
// (UserActions, ModerationButtons und ActionButton werden von der Seite eingesetzt, hier steht keine Berechtigungs- oder Aktionslogik).

type Streit = { open?: number; lost?: number } | undefined;

export function NutzerZeileLook({
  testId,
  name,
  meta,
  profi,
  gesperrt,
  streit,
  aktionen,
}: {
  testId: string;
  name: string;
  meta: string;
  profi: boolean;
  gesperrt: boolean;
  streit: Streit;
  aktionen: ReactNode;
}) {
  return (
    <li className="lk-admin-zeile" data-testid={testId}>
      <div className="lk-admin-zeile-kopf">
        <p className="lk-admin-zeile-name">
          {name}
          {profi ? <span className="lk-admin-marke">Profi</span> : null}
          {gesperrt ? <LookStatus ton="danger" label="Gesperrt" /> : null}
          {streit?.open ? (
            <Link href="/admin/zahlungsstreit" className="lk-admin-marke lk-admin-marke-link" data-testid="dispute-mark-open">Zahlungsstreit offen ({streit.open})</Link>
          ) : null}
          {streit?.lost ? (
            <Link href="/admin/zahlungsstreit?alle=1" className="lk-admin-marke lk-admin-marke-link" data-testid="dispute-mark-lost">Zahlungsstreit verloren ({streit.lost})</Link>
          ) : null}
        </p>
        <p className="lk-admin-zeile-meta">{meta}</p>
      </div>
      <MehrMenue>{aktionen}</MehrMenue>
    </li>
  );
}

export function ModerationZeileLook({
  author,
  authorHref,
  verwarnungen,
  wann,
  ausgeblendet,
  meldungen,
  text,
  gruende,
  zielHref,
  aktionen,
}: {
  author: string;
  authorHref: string;
  verwarnungen: number;
  wann: string;
  ausgeblendet: boolean;
  meldungen: number;
  text: string;
  gruende: string[];
  zielHref: string | null;
  aktionen: ReactNode;
}) {
  return (
    <li className="lk-admin-zeile" data-testid="moderation-item">
      <div className="lk-admin-zeile-kopf">
        <p className="lk-admin-zeile-name">
          <Link href={authorHref} className="lk-admin-link-text">{author}</Link>
          <span className="lk-admin-marke">{verwarnungen} Verwarnung{verwarnungen === 1 ? "" : "en"}</span>
          <LookStatus ton={ausgeblendet ? "warn" : "info"} label={ausgeblendet ? "ausgeblendet" : "sichtbar"} />
        </p>
        <p className="lk-admin-zeile-meta">{wann} Uhr · {meldungen} Meldung{meldungen === 1 ? "" : "en"}</p>
      </div>
      <p className="lk-admin-text">{text}</p>
      {gruende.length > 0 ? <p className="lk-admin-zeile-meta">Gründe: {gruende.join(" · ")}</p> : null}
      <div className="lk-admin-aktionen lk-admin-aktionen-offen">
        {zielHref ? <Link href={zielHref} className="lk-admin-link-text">Zur Seite</Link> : null}
        {aktionen}
      </div>
    </li>
  );
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Kurz nur bei einer UUID (mit der Langform im Titel); Schlüsselnamen wie „look_start_enabled“ bleiben vollständig und brechen um. */
export function kennungKurz(id: string): { text: string; titel?: string } {
  return UUID.test(id) ? { text: id.slice(0, 8), titel: id } : { text: id };
}

export function ProtokollZeileLook({
  aktion,
  objekt,
  kennung,
  wann,
  wer,
  vorher,
  nachher,
}: {
  aktion: string;
  objekt: string;
  kennung: string;
  wann: Date;
  wer: string;
  vorher: unknown;
  nachher: unknown;
}) {
  const k = kennungKurz(kennung);
  const hatInhalt = (v: unknown) => v !== null && v !== undefined && !(typeof v === "object" && Object.keys(v as object).length === 0);
  return (
    <li className="lk-admin-zeile lk-admin-zeile-protokoll">
      <p className="lk-admin-zeile-name">
        {aktion} <span className="lk-admin-zeile-meta" title={k.titel}>· {objekt} {k.text}</span>
      </p>
      <p className="lk-admin-zeile-meta">{formatDateTime(wann)} Uhr · {wer}</p>
      {hatInhalt(vorher) || hatInhalt(nachher) ? (
        <details className="lk-admin-diff">
          <summary>Vorher und nachher</summary>
          <pre>{JSON.stringify({ vorher, nachher }, null, 2)}</pre>
        </details>
      ) : null}
    </li>
  );
}
