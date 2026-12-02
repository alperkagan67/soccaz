import type { ReactNode } from "react";
import { BereichGate } from "@/components/BereichGate";
import { LookHuelle } from "@/components/look/LookHuelle";

// TURNIER_ONLY: dieser Bereich ist gesperrt ("Kommt bald"), Plattform-Admin ausgenommen (src/lib/turnier-only.ts).
export default function Layout({ children }: { children: ReactNode }) {
  // Neuer Look (Paket 5a, Schalter look_start_enabled, Standard AUS): die Hülle färbt den Bereich dunkel, die Sperre darunter bleibt unverändert
  return (
    <LookHuelle>
      <BereichGate>{children}</BereichGate>
    </LookHuelle>
  );
}
