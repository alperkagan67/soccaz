import type { ReactNode } from "react";
import { LookHuelle } from "@/components/look/LookHuelle";

// Neuer Look (Paket 5a, Schalter look_start_enabled, Standard AUS): die Seiten dieses Bereichs bleiben unverändert, die Hülle färbt sie dunkel und ergänzt die kompakte Fußzeile.
export default function Layout({ children }: { children: ReactNode }) {
  return <LookHuelle>{children}</LookHuelle>;
}
