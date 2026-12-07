"use client";

// Backlog 680: Antwortknöpfe einer Anfragekarte mit Hinweis, wenn die Anfrage erledigt ist.
import { useRouter } from "next/navigation";
import { useState } from "react";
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
};

/** Antwortknöpfe einer Anfragekarte. Ist die Anfrage erledigt, ersetzt der Hinweis mit dem nächsten Schritt die Knöpfe (nichts mehr zum Anklicken). */
export function AnfrageAntwort({ frei, ablehnen, uid, labels, startErledigt }: AntwortProps) {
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
      <FreiKnopf action={() => beiErledigt(frei(), setErledigt)} erfolg="Danke, die Halle ist als frei gemeldet." label="Halle ist frei" className="btn btn-primary !min-h-11 !px-4 text-sm" />
      <details className="w-full" data-testid="decline">
        <summary className="btn btn-ghost ui-focus !min-h-11 !px-4 cursor-pointer list-none text-sm">Halle ist belegt (Grund angeben)</summary>
        <div className="mt-2">
          <HallDeclineForm action={ablehnen} onErledigt={setErledigt} uid={uid} erfolg="Die Halle ist als belegt gemeldet." />
        </div>
      </details>
    </div>
  );
}
