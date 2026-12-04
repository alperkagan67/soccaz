import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { nichtGefundenZiel } from "@/lib/suche-einstieg";
import { gesperrtFuerNutzer } from "@/lib/turnier-only";
import { getCurrentUser } from "@/server/session";
import { sucheAssistentAn } from "@/server/suche-assistent";

// Backlog 529: dieselbe Seite für „gibt es nicht“ und „darfst Du nicht sehen“; sie bekommt keine Angaben zum Spiel.
export const metadata: Metadata = { title: "Spiel nicht gefunden" };

// Hauptlink wie die untere Leiste (gleiche Schalter); angemeldet zusätzlich „Meine Spiele“.
async function Wege() {
  const user = await getCurrentUser();
  const ziel = nichtGefundenZiel(gesperrtFuerNutzer(user), await sucheAssistentAn(), Boolean(user));
  return (
    <div className="flex flex-col gap-2">
      <Link href={ziel.href} className="btn btn-primary">{ziel.label}</Link>
      {user && <Link href="/app" className="btn btn-ghost">Meine Spiele</Link>}
    </div>
  );
}

export default function SpielNichtGefunden() {
  return (
    <section className="mx-auto mt-10 max-w-sm space-y-3 text-center" data-fehlerseite>
      <h1 className="text-2xl font-bold">Spiel nicht gefunden</h1>
      <p className="text-muted">Den Link gibt es nicht oder nicht mehr, oder das Spiel ist privat. Frag den Veranstalter nach einem neuen Link.</p>
      <Suspense>
        <Wege />
      </Suspense>
      <Link href="/" className="inline-flex min-h-11 items-center text-sm text-muted underline">Zur Startseite</Link>
    </section>
  );
}
