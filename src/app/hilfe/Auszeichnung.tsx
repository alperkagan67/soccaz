import Link from "next/link";
import { auszeichnen, fuelle } from "@/lib/hilfe-auszeichnung";

/**
 * Ein Hilfe-Text mit der kleinen Auszeichnung (`**fett**`, `[Text](/pfad)`) als React-Elemente. Kein dangerouslySetInnerHTML: Der Text wird zu Daten
 * (src/lib/hilfe-auszeichnung.ts) und von hier aus in `<strong>`, `<Link>` und Text umgesetzt; Linkziele sind nur interne Pfade. `werte` füllt {platzhalter}.
 */
export function Auszeichnung({ text, werte = {} }: { text: string; werte?: Record<string, string> }) {
  return (
    <>
      {auszeichnen(fuelle(text, werte)).map((teil, i) =>
        teil.art === "fett" ? (
          <strong key={i}>{teil.text}</strong>
        ) : teil.art === "link" ? (
          <Link key={i} href={teil.href} className="text-accent-fg underline">
            {teil.text}
          </Link>
        ) : (
          <span key={i}>{teil.text}</span>
        ),
      )}
    </>
  );
}
