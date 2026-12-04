import type { Metadata } from "next";
import Link from "next/link";

// Backlog 529: Detailseiten prüfen erst zur Anfragezeit, die Antwort bleibt dann HTTP 200 (Streaming, Next setzt noindex). Der Titel sagt, was da ist.
export const metadata: Metadata = { title: "Seite nicht gefunden" };

export default function NotFound() {
  return (
    <section className="mx-auto mt-10 max-w-sm space-y-3 text-center" data-fehlerseite>
      <h1 className="text-2xl font-bold">Seite nicht gefunden</h1>
      <p className="text-muted">Diese Seite gibt es nicht oder nicht mehr.</p>
      <Link href="/" className="btn btn-primary">Zur Startseite</Link>
    </section>
  );
}
