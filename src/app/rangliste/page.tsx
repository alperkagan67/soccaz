import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { PersonName } from "@/components/PersonName";
import { personRef } from "@/lib/lobby-namen";
import { berlinMonthRange } from "@/lib/time";
import { CITIES } from "@/lib/validation";
import { cityChallenge, pastChampions } from "@/server/city-challenge";
import { leaderboards } from "@/server/profiles";
import { getViewerSicht } from "@/server/viewer-sicht";
import { lookAn } from "@/server/look-schalter";
import { ListenTitel } from "@/components/look/ListenLook";

export const metadata: Metadata = { title: "Rangliste" };

export default async function RankingPage({ searchParams }: PageProps<"/rangliste">) {
  await connection();
  const sp = await searchParams;
  const city = typeof sp.city === "string" && (CITIES as readonly string[]).includes(sp.city) ? sp.city : undefined;
  const range = berlinMonthRange(typeof sp.monat === "string" ? sp.monat : undefined);
  const { sicht } = await getViewerSicht(); // AC-17: Spielernamen und Links nur für Angemeldete, sonst Initialen und Zahlen
  const [data, cities, champions] = await Promise.all([leaderboards({ city, monthStart: range.from, monthEnd: range.to }), cityChallenge(range.from, range.to), pastChampions(3)]);

  const imLook = await lookAn(); // Neuer Look (Paket L7c, Schalter look_start_enabled, Standard AUS): nur der Kopf ändert sich, Inhalte und Formulare sind dieselben Elemente
  return (
    <div className="space-y-8" {...(imLook ? { "data-liste": "" } : {})}>
      <header className="space-y-3">
        {imLook ? <ListenTitel titel="Rangliste" /> : <h1 className="text-3xl font-bold">Rangliste</h1>}
        <form className="flex flex-wrap gap-2">
          <select name="city" defaultValue={city ?? ""} aria-label="Stadt" className="field !w-auto">
            <option value="">Ganz NRW</option>
            {CITIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <input type="month" name="monat" defaultValue={range.month} aria-label="Monat" className="field !w-auto" />
          {/* Ohne Wertung im Monat ist der Weg zu den offenen Spielen die eine Hauptaktion (Backlog 601) */}
          <button className={data.monthly.length === 0 ? "btn btn-ghost" : "btn btn-primary"}>Anzeigen</button>
        </form>
      </header>

      <section className="space-y-2" aria-labelledby="stadt-h">
        <h2 id="stadt-h" className="text-lg font-semibold">Stadt-Challenge im {range.label}</h2>
        <p className="text-xs text-muted">Siege von Teams einer Stadt gegen Teams anderer Städte. Spiele innerhalb einer Stadt zählen nicht.</p>
        {cities.length === 0 ? (
          <p className="text-sm text-muted">Noch keine Spiele zwischen Städten.</p>
        ) : (
          <ol className="space-y-2" data-testid="city-challenge">
            {cities.map((c, i) => (
              <li key={c.city} className="card flex items-center justify-between">
                <span><span className="mr-2 text-muted">{i + 1}.</span><span className="font-semibold">{c.city}</span></span>
                <span className="font-bold">{c.wins} <span className="text-xs font-normal text-muted">Siege in {c.games} Spielen</span></span>
              </li>
            ))}
          </ol>
        )}
        {champions.length > 0 && <p className="text-xs text-muted">Frühere Sieger: {champions.map((c) => `${c.month}: ${c.city}`).join(" · ")}</p>}
      </section>

      <section className="space-y-2" aria-labelledby="monat-h">
        <h2 id="monat-h" className="text-lg font-semibold">
          Teams im {range.label}
        </h2>
        {data.monthly.length === 0 ? (
          <div className="space-y-3" data-leer-weiter="">
            <p className="text-sm text-muted">In diesem Monat wurden noch keine Spiele gewertet.</p>
            <Link href="/suche" className="btn btn-primary">Offene Spiele ansehen</Link>
          </div>
        ) : (
          <div className="card overflow-x-auto !p-0">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted">
                <tr>
                  <th className="p-2">#</th>
                  <th>Team</th>
                  <th>Sp</th>
                  <th>S-U-N</th>
                  <th>Tore</th>
                  <th className="pr-3 text-right">Pkt</th>
                </tr>
              </thead>
              <tbody>
                {data.monthly.map((t, i) => (
                  <tr key={t.id} className="border-t border-line">
                    <td className="p-2">{i + 1}</td>
                    <td>
                      <Link href={`/teams/${t.slug}`} className="inline-flex min-h-11 items-center font-semibold hover:text-accent-fg">
                        {t.name}
                      </Link>
                      <span className="block text-xs text-muted">{t.city}</span>
                    </td>
                    <td>{t.played}</td>
                    <td>
                      {t.wins}-{t.draws}-{t.losses}
                    </td>
                    <td>
                      {t.gf} ({t.gd > 0 ? "+" : ""}
                      {t.gd})
                    </td>
                    <td className="pr-3 text-right font-bold">{t.points}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="space-y-2" aria-labelledby="elo-h">
        <h2 id="elo-h" className="text-lg font-semibold">
          Stärkste Teams (Elo)
        </h2>
        <p className="text-xs text-muted">Ab 5 gespielten Spielen. Siege gegen stärkere Gegner zählen mehr.</p>
        {data.teamElo.length === 0 ? (
          <p className="text-sm text-muted">Noch kein Team hat 5 Spiele.</p>
        ) : (
          <ol className="space-y-2">
            {data.teamElo.map((t, i) => (
              <li key={t.id} className="card flex items-center justify-between">
                <span>
                  <span className="mr-2 text-muted">{i + 1}.</span>
                  <Link href={`/teams/${t.slug}`} className="inline-flex min-h-11 items-center font-semibold hover:text-accent-fg">
                    {t.name}
                  </Link>{" "}
                  <span className="text-xs text-muted">{t.city}</span>
                </span>
                <span className="font-bold">{t.elo}</span>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section className="space-y-2" aria-labelledby="tor-h">
        <h2 id="tor-h" className="text-lg font-semibold">
          Torjäger
        </h2>
        {data.scorers.length === 0 ? (
          <p className="text-sm text-muted">Noch keine Tore.</p>
        ) : (
          <ol className="space-y-2">
            {data.scorers.map((p, i) => {
              const person = personRef(sicht, p.id, p.name, i, p.gastSichtbar, p.profilOffen);
              return (
              <li key={person.key} className="card flex items-center justify-between">
                <span>
                  <span className="mr-2 text-muted">{i + 1}.</span>
                  <PersonName person={person} className="font-semibold" />
                </span>
                <span className="font-bold">
                  {p.goals} <span className="text-xs font-normal text-muted">in {p.matches} Spielen</span>
                </span>
              </li>
              );
            })}
          </ol>
        )}
      </section>

      <section className="space-y-2" aria-labelledby="pelo-h">
        <h2 id="pelo-h" className="text-lg font-semibold">
          Beste Spieler (Elo)
        </h2>
        {data.playerElo.length === 0 ? (
          <p className="text-sm text-muted">Noch kein Spieler hat 5 Spiele.</p>
        ) : (
          <ol className="space-y-2">
            {data.playerElo.map((p, i) => {
              const person = personRef(sicht, p.id, p.name, i, p.gastSichtbar, p.profilOffen);
              return (
              <li key={person.key} className="card flex items-center justify-between">
                <span>
                  <span className="mr-2 text-muted">{i + 1}.</span>
                  <PersonName person={person} className="font-semibold" />
                </span>
                <span className="font-bold">{p.elo}</span>
              </li>
              );
            })}
          </ol>
        )}
      </section>
    </div>
  );
}
