import type { ReactNode } from "react";
import { HallenBereichGate } from "@/components/BereichGate";

// TURNIER_ONLY: der Hallenbereich ist gesperrt ("Kommt bald"), ausgenommen Plattform-Admin und Konten mit Hallenzugang (Zusage zu Turnieren). /halle/anfragen sperrt zusätzlich selbst.
export default function Layout({ children }: { children: ReactNode }) {
  return <HallenBereichGate>{children}</HallenBereichGate>;
}
