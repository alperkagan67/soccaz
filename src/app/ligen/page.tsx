import type { Metadata } from "next";
import Link from "next/link";
import { listLeagues } from "@/server/leagues";
import { lookAn } from "@/server/look-schalter";
import { ListenKopf, ListenTitel } from "@/components/look/ListenLook";

export const metadata: Metadata = { title: "Ligen" };

export default async function LeaguesPage({ searchParams }: PageProps<"/ligen">) {
  const sp = await searchParams;
  const all = sp.alle === "1";
  const leagues = await listLeagues({ includeFinished: all });
  const imLook = await lookAn(); // Neuer Look (Paket L7c, Schalter look_start_enabled, Standard AUS): nur der Kopf ändert sich, Inhalte und Formulare sind dieselben Elemente
  return (
    <div className="space-y-5" {...(imLook ? { "data-liste": "" } : {})}>
      {imLook ? (
        <ListenKopf titel="Ligen" lead="Alle gespielten Spiele zwischen den Teams einer Liga zählen automatisch für die Tabelle." />
      ) : (
      <header className="space-y-1">
        <h1 className="text-3xl font-bold">Ligen</h1>
        <p className="text-muted">Alle gespielten Spiele zwischen den Teams einer Liga zählen automatisch für die Tabelle.</p>
      </header>
      )}
      {leagues.length === 0 ? (
        <p className="card text-muted">Gerade läuft keine Liga.</p>
      ) : (
        <ul className="space-y-2">
          {leagues.map((l) => (
            <li key={l.id}>
              <Link href={`/ligen/${l.id}`} className={imLook ? "lk-karte lk-zeile lk-karte-link flex items-center justify-between gap-3" : "card flex items-center justify-between gap-3 hover:border-accent/50"}>
                <span>
                  <span className="font-semibold">{l.name}</span>
                  <span className="block text-sm text-muted">
                    {l.city ?? "Ganz NRW"} · {l.starts_on} bis {l.ends_on}
                  </span>
                </span>
                <span className="text-right text-sm">
                  {l.status === "finished" ? <span className="text-accent-fg">Meister: {l.champion ?? "–"}</span> : <span className="text-muted">{l.teams} Teams</span>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Link href={all ? "/ligen" : "/ligen?alle=1"} className="text-sm text-accent-fg underline">
        {all ? "Nur laufende Ligen" : "Auch beendete Ligen zeigen"}
      </Link>
    </div>
  );
}
