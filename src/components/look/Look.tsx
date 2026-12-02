import type { ReactNode } from "react";
import { lookAn } from "@/server/look-schalter";
import { LookSeite } from "./LookSeite";

/**
 * Weiche für Seiten im neuen Look. Schalter AUS (Standard): die Kinder kommen unverändert zurück, ohne Hülle, Marker und Stil.
 * Schalter AN: die Kinder stehen in der Look-Hülle (dunkles Rasengrün, Haut für Kopf, Navigation und Fußzeile über den Marker).
 */
export async function Look({ children }: { children: ReactNode }) {
  if (!(await lookAn())) return <>{children}</>;
  return <LookSeite>{children}</LookSeite>;
}
