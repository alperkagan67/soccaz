import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/server/session";
import { zahlungenAus } from "@/server/zahlungen-aus";
import { earliestStartInput, myAdminTeams } from "@/server/requests";
import { sucheAssistentAn } from "@/server/suche-assistent";
import { RequestForm } from "./RequestForm";
import { SucheAssistent } from "./SucheAssistent";

// Mit dem Assistenten (Schalter) heißt die Seite neutral "Spiel suchen" (beide Wege), ohne ihn bleibt der bisherige Titel.
export async function generateMetadata(): Promise<Metadata> {
  return { title: (await sucheAssistentAn()) ? "Spiel suchen" : "Spiel mit festem Termin suchen" };
}

export default async function NewRequestPage({ searchParams }: PageProps<"/app/suche/neu">) {
  const sp = await searchParams;
  const opponent = typeof sp.gegner === "string" ? sp.gegner.slice(0, 80) : undefined;
  if (opponent) redirect(`/teams/${encodeURIComponent(opponent)}`); // Herausfordern geht jetzt mit einem Klick auf der Teamseite
  const user = await requireUser("/app/suche/neu");
  const teams = await myAdminTeams(user.id);
  const min = earliestStartInput();

  // Neue Seite als Assistent (Schalter suche_assistent_enabled, Standard AUS): ohne ihn bleibt alles wie bisher. Ohne Captain-Team zeigt auch der Assistent die bisherige Karte "Team gründen".
  if (teams.length > 0 && (await sucheAssistentAn())) {
    return (
      <section className="mx-auto mt-4 max-w-md space-y-4">
        <SucheAssistent teams={teams} min={min} minTag={min.slice(0, 10)} />
      </section>
    );
  }

  return (
    <section className="mx-auto mt-4 max-w-md space-y-4">
      <h1 className="text-2xl font-bold">Spiel mit festem Termin suchen</h1>
      <p className="text-sm text-muted">Du legst Zeit und Dauer fest, jedes Team kann das Spiel unter „Offene Spiele“ annehmen. Lieber flexibel? Dann nutze das <Link href="/matchmaking" className="text-accent-fg underline">Matchmaking</Link>.</p>
      {teams.length === 0 ? (
        <div className="card space-y-3">
          <p className="text-muted">Du brauchst ein Team, bei dem du Captain bist.</p>
          <Link href="/app/teams/neu" className="btn btn-primary w-full">Team gründen</Link>
        </div>
      ) : (
        <RequestForm teams={teams} min={min} aus={await zahlungenAus()} />
      )}
    </section>
  );
}
