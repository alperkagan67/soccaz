"use client";

// Backlog 680: Antwortknöpfe einer Anfragekarte mit Hinweis, wenn die Anfrage erledigt ist.
import { useRouter } from "next/navigation";
import { useState } from "react";
import { DEFAULT_LOCALE, translator, type Locale } from "@/lib/i18n";
import type { ActionState } from "@/lib/validation";
import { beiErledigt, ErledigtHinweis, FreiKnopf, useMeldung, type Erledigt, type ErledigtLabels } from "./Antwort";
import { HallDeclineForm } from "./HallDeclineForm";

type AntwortProps = {
  frei: () => Promise<ActionState>;
  ablehnen: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  uid: string;
  labels: ErledigtLabels;
  /** Nur für Tests und die Darstellung: Karte startet schon im Zustand „erledigt“. */
  startErledigt?: Erledigt;
  /** Sprache der Texte (Standard Deutsch). */
  locale?: Locale;
};

/** Antwortknöpfe einer Anfragekarte. Ist die Anfrage erledigt, ersetzt der Hinweis mit dem nächsten Schritt die Knöpfe (nichts mehr zum Anklicken). */
export function AnfrageAntwort({ frei, ablehnen, uid, labels, startErledigt, locale = DEFAULT_LOCALE }: AntwortProps) {
  const tr = translator(locale);
  const [erledigt, setErledigt] = useState<Erledigt | null>(startErledigt ?? null);
  const router = useRouter();
  const melde = useMeldung();
  if (erledigt) {
    return (
      <ErledigtHinweis
        {...erledigt}
        labels={labels}
        onAktualisieren={() => {
          router.refresh();
          melde(labels.aktualisiert);
        }}
      />
    );
  }
  return (
    <div className="flex flex-wrap items-start gap-2">
      <FreiKnopf action={() => beiErledigt(frei(), setErledigt)} erfolg={tr("halle.anfr.erfolgFrei")} label={tr("halle.anfr.frei")} pendingText={tr("halle.mitarbeiter.warten")} className="btn btn-primary !min-h-11 !px-4 text-sm" />
      <details className="w-full" data-testid="decline">
        <summary className="btn btn-ghost ui-focus !min-h-11 !px-4 cursor-pointer list-none text-sm">{tr("halle.anfr.belegt")}</summary>
        <div className="mt-2">
          <HallDeclineForm action={ablehnen} onErledigt={setErledigt} uid={uid} erfolg={tr("halle.anfr.erfolgBelegt")} locale={locale} />
        </div>
      </details>
    </div>
  );
}
