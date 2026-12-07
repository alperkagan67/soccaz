import type { Metadata } from "next";
import { nextQuarterHourInput } from "@/lib/time";
import Link from "next/link";
import { EinladungslinkFeld } from "@/app/einladung/EinladungslinkFeld";
import { privatspielTeamsFuer } from "@/server/privategame";
import { requireUser } from "@/server/session";
import { accessHolders } from "@/server/venue-access-rules";
import { listPublicVenues } from "@/server/venues";
import { getT } from "@/server/locale";
import { zahlungenAus } from "@/server/zahlungen-aus";
import { PrivateGameForm } from "./PrivateGameForm";

export const metadata: Metadata = { title: "Privatspiel anlegen" };

export default async function NewPrivateGamePage() {
  const user = await requireUser("/app/privatspiel/neu");
  // Freiwillige Hallenwahl (Vertrag 011 AC-16): nur freigegebene, aktive Hallen; mit Zugang muss die Halle zusagen
  const mitZugang = new Set((await accessHolders()).keys());
  const hallen = (await listPublicVenues()).map((v) => ({ id: v.id, name: v.name, city: v.city, mitZugang: mitZugang.has(v.id) }));
  const teams = await privatspielTeamsFuer(user.id);
  return (
    <section className="mx-auto mt-4 max-w-md space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Privatspiel anlegen</h1>
        <p className="text-sm text-muted">Ein Spiel deines Teams gegen ein anderes Team: nicht öffentlich, nur über den Einladungslink erreichbar, zählt nicht für die Rangliste. Du legst es als Captain für dein vollständiges Team an und schickst den Link an den Captain des Gegners; eure Spieler tragen sich danach in der Lobby ein.</p>
      </div>
      {teams.length === 0 ? (
        <div className="card space-y-3" data-testid="privatspiel-kein-team">
          <p className="text-sm">Ein Privatspiel legt der Captain eines Teams an. Du hast noch kein Team, bei dem du Captain bist. Zwei Wege:</p>
          <Link href="/app/teams/neu?next=%2Fapp%2Fprivatspiel%2Fneu" className="btn btn-primary w-full">Eigenes Team gründen (du wirst Captain)</Link>
          <EinladungslinkFeld zurueck="privatspiel" />
          <p className="text-sm text-muted">Spielst du schon in einem Team, legt dessen Captain das Spiel an; du trägst dich danach in der Lobby ein.</p>
        </div>
      ) : (
        <PrivateGameForm min={nextQuarterHourInput()} defaultCity={user.city} aus={await zahlungenAus()} hallen={hallen} teams={teams} locale={(await getT()).locale} />
      )}
    </section>
  );
}
