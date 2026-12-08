import type { Metadata } from "next";
import Link from "next/link";
import { Pager } from "@/components/Pager";
import { personRef, zeigtProfilfelder } from "@/lib/lobby-namen";
import { CITIES } from "@/lib/validation";
import { listPlayers } from "@/server/profiles";
import { getViewerSicht } from "@/server/viewer-sicht";
import { lookAn } from "@/server/look-schalter";
import { ListenKopf, ListenZeile } from "@/components/look/ListenLook";
import { positionAnzeige } from "@/lib/position-anzeige";

export const metadata: Metadata = { title: "Spieler" };

export default async function PlayersPage({ searchParams }: PageProps<"/spieler">) {
  const sp = await searchParams;
  // AC-17 (Entscheid t2q 2026-11-24): Gäste und reine Betreiber sehen Initialen und Zahlen, ohne Link, ohne Position; die Namenssuche gilt nur für Angemeldete (für alle anderen wird `q` auch in der Adresse ignoriert: sonst ließen sich Namen über die Trefferliste erraten)
  const { sicht } = await getViewerSicht();
  const member = sicht === "member";
  const q = member && typeof sp.q === "string" ? sp.q.trim().slice(0, 60) || undefined : undefined;
  const city = typeof sp.city === "string" && (CITIES as readonly string[]).includes(sp.city) ? sp.city : undefined;
  const page = Math.max(1, Number(typeof sp.page === "string" ? sp.page : 1) || 1);
  const { rows, hasMore } = await listPlayers({ q, city, page }, !member);
  const imLook = await lookAn(); // Neuer Look (Paket L4c, Schalter look_start_enabled, Standard AUS): nur Kopf und Zeilen-Rahmen ändern sich

  return (
    <div className="space-y-5" {...(imLook ? { "data-liste": "" } : {})}>
      {imLook ? <ListenKopf titel="Spieler" /> : <h1 className="text-3xl font-bold">Spieler</h1>}
      <form className="flex flex-wrap gap-2" role="search">
        {member && <input name="q" defaultValue={q} placeholder="Name suchen" aria-label="Name" className="field !w-auto min-w-0 flex-1" />}
        <select name="city" defaultValue={city ?? ""} aria-label="Stadt" className="field !w-auto">
          <option value="">Alle Städte</option>
          {CITIES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <button className="btn btn-primary">Suchen</button>
      </form>
      {rows.length === 0 ? (
        <p className="text-muted">Keine Spieler gefunden.</p>
      ) : (
        <ul className="space-y-2">
          {rows.map((p, i) => {
            const person = personRef(sicht, p.id, p.name, i, p.gastSichtbar, p.profilOffen);
            const inhalt = (
              <>
                <span>
                  <span className="font-semibold" data-testid="person-name">{person.label}</span>
                  {p.isVerifiedPro && <span className="ml-2 rounded bg-accent-soft px-1.5 py-0.5 text-xs text-accent-fg">Profi</span>}
                  <span className="block text-sm text-muted">{(zeigtProfilfelder(sicht, p.gastSichtbar, p.profilOffen) ? [p.city, positionAnzeige(p.position)] : []).filter(Boolean).join(" · ") || "Keine Angaben"}</span>
                </span>
                {zeigtProfilfelder(sicht, p.gastSichtbar, p.profilOffen) ? (
                  <span className="text-right text-sm text-muted">
                    {p.matches ?? 0} {p.matches === 1 ? "Spiel" : "Spiele"} · {p.goals ?? 0} {p.goals === 1 ? "Tor" : "Tore"}
                  </span>
                ) : null}
              </>
            );
            if (imLook) {
              return (
                <li key={person.key}>
                  <ListenZeile href={person.href}>{inhalt}</ListenZeile>
                </li>
              );
            }
            return (
              <li key={person.key}>
                {person.href ? (
                  <Link href={person.href} className="card flex items-center justify-between hover:border-accent/50">{inhalt}</Link>
                ) : (
                  <div className="card flex items-center justify-between">{inhalt}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <Pager path="/spieler" params={{ q, city }} page={page} hasMore={hasMore} />
    </div>
  );
}
