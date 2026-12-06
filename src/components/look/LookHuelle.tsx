import type { ReactNode } from "react";
import { Suspense } from "react";
import { lookAn } from "@/server/look-schalter";
import { LookFuss } from "./LookFuss";
import { LookSeite } from "./LookSeite";

/**
 * Hülle für ganze Bereiche (Segment-Layouts, Paket 5a): die Seiten darunter bleiben Zeichen für Zeichen wie bisher, nehmen aber bei eingeschaltetem Schalter (look_start_enabled) die dunkle
 * Rasengrün-Haut an (Variablen am body, Fundament) und bekommen die kompakte Look-Fußzeile (die bisherige Fußzeile wird dann ausgeblendet). Schalter AUS (Standard): die Kinder kommen
 * unverändert zurück, ohne Hülle, Marker und Stil.
 * Die Kinder stehen in einem eigenen Element ohne Kasten (Backlog 633): Beim Verstecken eines noch nicht bedienbaren Activity-Abschnitts läuft React 19 über dessen Ende hinaus und versteckt
 * alle folgenden Geschwister mit; ohne die Klammer traf das die Fußzeile, und sie blieb versteckt.
 */
export async function LookHuelle({ children }: { children: ReactNode }) {
  if (!(await lookAn())) return <>{children}</>;
  return (
    <LookSeite>
      <div data-look-inhalt>{children}</div>
      <Suspense fallback={null}>
        <LookFuss kompakt />
      </Suspense>
    </LookSeite>
  );
}
