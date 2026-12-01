import { Suspense, type ReactNode } from "react";
import { bereichGesperrt, halleGesperrt } from "@/server/turnier-only";
import { KommtBald } from "./KommtBald";

async function Gate({ children }: { children: ReactNode }) {
  if (await bereichGesperrt()) return <KommtBald />;
  return <>{children}</>;
}

async function HalleGate({ children }: { children: ReactNode }) {
  if (await halleGesperrt()) return <KommtBald />;
  return <>{children}</>;
}

/** Wie BereichGate, nur für /halle: Konten mit Hallenzugang kommen auch bei TURNIER_ONLY hinein (halleGesperrt). */
export function HallenBereichGate({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={null}>
      <HalleGate>{children}</HalleGate>
    </Suspense>
  );
}

/** Hüllt einen Bereich: bei TURNIER_ONLY (und ohne Plattform-Admin) wird statt der Seite "Kommt bald" gezeigt; die Seite selbst wird dann nicht gerendert. */
export function BereichGate({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={null}>
      <Gate>{children}</Gate>
    </Suspense>
  );
}
