import type { ReactNode } from "react";
import { LookHuelle } from "@/components/look/LookHuelle";

// Neuer Look (Paket 5a, Schalter look_start_enabled, Standard AUS): nur die Hülle (dunkel, kompakte Fußzeile); der Text dieser Seite bleibt unverändert (Sonderseite, Look klein).
export default function Layout({ children }: { children: ReactNode }) {
  return <LookHuelle>{children}</LookHuelle>;
}
