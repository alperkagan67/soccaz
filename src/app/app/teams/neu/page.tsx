import type { Metadata } from "next";
import { safeInternalPath } from "@/lib/safe-path";
import { requireUser } from "@/server/session";
import { TeamForm } from "./TeamForm";
import { lookAn } from "@/server/look-schalter";
import { TeamGruendenKarte, TeamGruendenKopf } from "./TeamLook";

export const metadata: Metadata = { title: "Team gründen" };

export default async function NewTeamPage({ searchParams }: PageProps<"/app/teams/neu">) {
  const sp = await searchParams;
  // Rücksprungziel (z. B. ins Turnier): nur interne Pfade; die endgültige Prüfung macht createTeamAction
  const raw = typeof sp.next === "string" ? sp.next : "";
  const next = safeInternalPath(raw, null) ?? undefined; // gemeinsame Regel: auch Tab, Zeilenumbruch und andere Steuerzeichen sind verboten ("/<TAB>/evil" würde zu "//evil")
  const user = await requireUser(next ? `/app/teams/neu?next=${encodeURIComponent(next)}` : "/app/teams/neu");
  // Neuer Look (Paket L4a, Schalter look_start_enabled, Standard AUS): nur der Rahmen wird anders dargestellt; die bestehende TeamForm (Felder, Prüfung, createTeamAction) ist unverändert
  if (await lookAn()) {
    return (
      <div className="mx-auto max-w-md space-y-4" data-teamgruenden>
        <TeamGruendenKopf zurueck={next} />
        <TeamGruendenKarte>
          <TeamForm defaultCity={user.city ?? "Gelsenkirchen"} next={next} />
        </TeamGruendenKarte>
      </div>
    );
  }
  return (
    <section className="mx-auto mt-4 max-w-md space-y-4">
      <h1 className="text-2xl font-bold">Team gründen</h1>
      <p className="text-muted">Danach lädst du deine Spieler per Link ein.</p>
      <TeamForm defaultCity={user.city ?? "Gelsenkirchen"} next={next} />
    </section>
  );
}
