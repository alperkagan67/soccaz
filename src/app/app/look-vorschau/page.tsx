import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Look } from "@/components/look/Look";
import { LinkButton } from "@/components/ui/LinkButton";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageShell } from "@/components/ui/PageShell";
import { StateMessage } from "@/components/ui/StateMessage";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { isPlatformAdmin } from "@/lib/roles";
import { lookAn } from "@/server/look-schalter";
import { requireUser } from "@/server/session";

export const metadata: Metadata = { title: "Look-Vorschau", robots: { index: false } };

/**
 * Vorschau des Looks im Standard-Gerüst (Paket 1): nur für Plattform-Admins und nur bei eingeschaltetem Schalter `look_start_enabled`, sonst 404 (kein Hinweis, dass es die Seite gibt).
 * Zeigt Kopf, Navigation und Fußzeile der App im Look sowie die bestehenden Bausteine (Karte, Knöpfe, Status, Meldung); dient den Tests und den Bildern.
 */
export default async function LookVorschauPage() {
  const user = await requireUser("/app/look-vorschau");
  if (!isPlatformAdmin(user) || !(await lookAn())) notFound();
  return (
    <Look>
      <PageShell width="narrow">
        <PageHeader standLabel="Dein Stand" title="Look-Vorschau" meta="Standard-Gerüst im dunklen Rasengrün" stand={<p className="font-semibold">Kopf, Navigation und Fußzeile nehmen die Werte des Looks an.</p>} action={{ label: "Zurück zu Meine Spiele", href: "/app" }} />
        <section className="card space-y-3" aria-label="Bausteine" data-testid="look-bausteine">
          <h2 className="lk-anzeige text-2xl">Bausteine</h2>
          <p className="text-muted">Karte, Knöpfe und Status stammen aus den bisherigen Klassen und lesen die Variablen des Looks.</p>
          <div className="flex flex-wrap gap-2">
            <LinkButton href="/app" variant="primary">Hauptaktion</LinkButton>
            <LinkButton href="/hilfe" variant="secondary">Ruhige Aktion</LinkButton>
          </div>
          <div className="flex flex-wrap gap-2">
            <StatusBadge status="ok" label="Aktiv" viewer="self" />
            <StatusBadge status="info" label="Offen" viewer="self" />
            <StatusBadge status="neutral" label="Beendet" viewer="self" />
          </div>
        </section>
        <StateMessage kind="empty" title="Noch keine Spiele" reason="So sieht ein leerer Zustand im Look aus." action={{ label: "Spiel suchen", href: "/suche" }} />
      </PageShell>
    </Look>
  );
}
