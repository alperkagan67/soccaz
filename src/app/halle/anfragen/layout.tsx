import type { ReactNode } from "react";
import { BereichGate } from "@/components/BereichGate";

// TURNIER_ONLY: das Hallen-Onboarding bleibt gesperrt (auch für Konten mit Hallenzugang; seine Aktionen prüfen das ebenfalls).
export default function Layout({ children }: { children: ReactNode }) {
  return <BereichGate>{children}</BereichGate>;
}
