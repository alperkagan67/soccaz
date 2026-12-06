import type { Metadata } from "next";
import Link from "next/link";
import { safeInternalPath } from "@/lib/safe-path";
import { formatDateTime } from "@/lib/time";
import { listNotifications } from "@/server/notifications";
import { requireUser } from "@/server/session";
import { MarkReadOnView } from "./MarkReadOnView";
import { lookAn } from "@/server/look-schalter";
import { ListenKopf } from "@/components/look/ListenLook";

export const metadata: Metadata = { title: "Benachrichtigungen" };

export default async function NotificationsPage() {
  const user = await requireUser("/app/benachrichtigungen");
  const items = await listNotifications(user.id);
  const hasUnread = items.some((n) => !n.readAt);
  const imLook = await lookAn(); // Neuer Look (Paket L8, Schalter look_start_enabled, Standard AUS): nur Kopf und Gestaltung ändern sich, Inhalt und Aktionen sind unverändert
  // eigener Name (nicht wie der Menüpunkt „Einstellungen“), unter der Überschrift, kein Knopf: auf dieser Seite gibt es keine Hauptaktion
  const einstellungenLink = <Link href="/app/einstellungen/benachrichtigungen" className="inline-flex min-h-11 items-center text-sm text-accent-fg underline underline-offset-4">Benachrichtigungen einstellen</Link>;

  return (
    <div className="space-y-4" {...(imLook ? { "data-liste": "" } : {})}>
      <div>
        {imLook ? <ListenKopf titel="Benachrichtigungen" /> : <h1 className="text-2xl font-bold">Benachrichtigungen</h1>}
        {einstellungenLink}
      </div>

      {hasUnread && <MarkReadOnView />}
      {items.length === 0 ? (
        <p className="card text-muted">Noch keine Benachrichtigungen.</p>
      ) : (
        <ul className="space-y-2">
          {items.map((n) => {
            const body = (
              <>
                <span className="flex items-baseline justify-between gap-2">
                  <span className="font-semibold">{n.title}</span>
                  <span className="shrink-0 text-xs text-muted">{formatDateTime(n.createdAt)}</span>
                </span>
                <span className="block text-sm text-muted">{n.body}</span>
              </>
            );
            const tone = n.readAt ? "" : "border-accent";
            const href = safeInternalPath(n.url, null); // Altzeilen mit ungültiger Adresse werden nicht verlinkt
            return (
              <li key={n.id}>
                {href ? (
                  <Link href={href} className={imLook ? `lk-karte lk-karte-link block ${tone}` : `card block hover:border-accent ${tone}`}>{body}</Link>
                ) : (
                  <div className={`card ${tone}`}>{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
