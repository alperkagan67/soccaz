import type { ReactNode } from "react";
import { HallenBereichGate } from "@/components/BereichGate";
import { LookHuelle } from "@/components/look/LookHuelle";

// TURNIER_ONLY: der Hallenbereich ist gesperrt ("Kommt bald"), ausgenommen Plattform-Admin und Konten mit Hallenzugang (Zusage zu Turnieren). /halle/anfragen sperrt zusätzlich selbst.
export default function Layout({ children }: { children: ReactNode }) {
  // Neuer Look (Paket L6, Schalter look_start_enabled, Standard AUS): die Hülle färbt den Bereich dunkel, das Gate darunter bleibt unverändert
  return (
    <LookHuelle>
      <HallenBereichGate>{children}</HallenBereichGate>
    </LookHuelle>
  );
}
