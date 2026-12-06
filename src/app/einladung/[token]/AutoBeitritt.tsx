"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { beitretenMitAbsichtAction } from "@/server/einladung-absicht-actions";
import { merkeAktion } from "@/lib/install-hinweis";

/**
 * Auto-Beitritt nach Anmeldung und Willkommen (Team-Pflicht): ruft GENAU EINMAL die Server-Aktion auf (POST) und geht danach auf die Teamseite.
 * Nur Verhalten und eine Statuszeile (role="status"); Klassen kommen über Props, damit Standard- und Look-Seite dieselbe Komponente nutzen.
 * Schlägt der Beitritt fehl (z. B. Team voll), steht die Meldung (role="alert") da und `ersatz` (der Knopf "Team beitreten") bleibt bedienbar: keine Sackgasse.
 */
export function AutoBeitritt({ token, statusText, className, statusClassName, fehlerClassName, ersatz }: { token: string; statusText: string; className?: string; statusClassName?: string; fehlerClassName?: string; ersatz?: ReactNode }) {
  const router = useRouter();
  const gestartet = useRef(false);
  const [fehler, setFehler] = useState<string | null>(null);

  useEffect(() => {
    if (gestartet.current) return; // React im Entwicklungsmodus ruft Effekte doppelt auf: nie zweimal beitreten
    gestartet.current = true;
    beitretenMitAbsichtAction(token).then(
      (r) => {
        if (r.ok) {
          merkeAktion(window.localStorage); // sinnvolle Aktion: danach darf der Installationshinweis kommen (Backlog 378)
          router.replace(`/teams/${r.teamSlug}?beigetreten=1`);
        }
        else setFehler(r.error);
      },
      () => setFehler("Das hat nicht geklappt. Bitte versuch es noch einmal."),
    );
  }, [token, router]);

  return (
    <div className={className} data-testid="auto-beitritt">
      {fehler === null ? (
        <p role="status" className={statusClassName}>{statusText}</p>
      ) : (
        <>
          <p role="alert" className={fehlerClassName}>{fehler}</p>
          {ersatz}
        </>
      )}
    </div>
  );
}
